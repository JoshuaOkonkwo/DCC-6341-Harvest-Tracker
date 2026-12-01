import { createHash } from "node:crypto";
import type { HarvestImportIssue } from "../../../shared/harvest-reports.js";
import { isManualStage, stageApplies, stageName } from "../lib/growthStages.js";
import { calendarDate, type GardenSpreadsheet } from "../lib/harvestReportRows.js";
import { httpError } from "../lib/httpError.js";
import { PHOTO_BUCKET, plantingFolder, removePhotoFiles } from "../lib/photoStorage.js";
import type { Executor } from "../repositories/executor.js";
import { insertGardenBed, patchGardenBed } from "../repositories/gardenBedRepository.js";
import {
  insertReportHarvests,
  MAX_REPLACEMENT_RECORDS,
  parkReportPlantings,
  readExistingHarvests,
  readReportBeds,
  readReportMilestones,
  readReportObservations,
  readReportPhotos,
  readReportPlantings,
  removeReportRecords,
  writeReportPlanting,
} from "../repositories/harvestReportRepository.js";
import { setStageReachedAt } from "../repositories/milestoneRepository.js";
import type { NewHarvest } from "../repositories/harvestRepository.js";
import {
  listStoredFilesInGarden,
  removeStoredFiles,
} from "../repositories/storedFileRepository.js";
import { followHarvests, followPlantingChange, reachPlanted } from "./plantingStages.js";

export async function gardenReportSnapshot(tx: Executor, gardenId: string, lock: boolean) {
  // Beds must lock before plantings, matching garden-bed and planting mutations.
  const beds = await readReportBeds(tx, gardenId, lock);
  const plantings = await readReportPlantings(tx, gardenId, { lock });
  const ids = plantings.map(({ id }) => id);
  const harvests = await readExistingHarvests(tx, ids, lock);
  const observations = await readReportObservations(tx, ids);
  const milestones = await readReportMilestones(tx, ids);
  const files = (await listStoredFilesInGarden(tx, gardenId, PHOTO_BUCKET)).sort((a, b) =>
    a.id.localeCompare(b.id),
  );
  if (
    [beds, plantings, harvests, observations, milestones, files].some(
      (rows) => rows.length > MAX_REPLACEMENT_RECORDS,
    )
  ) {
    throw httpError(400, "This garden has too many records to replace from a spreadsheet.");
  }
  const photos = await readReportPhotos(
    tx,
    files.map(({ id }) => id),
  );
  return { beds, plantings, harvests, observations, milestones, files, photos };
}
type Snapshot = Awaited<ReturnType<typeof gardenReportSnapshot>>;

export function emptyReportSnapshot(): Snapshot {
  return {
    beds: [],
    plantings: [],
    harvests: [],
    observations: [],
    milestones: [],
    files: [],
    photos: [],
  };
}

export function replacementConfirmation(
  file: Buffer,
  userId: string,
  garden: { id: string; updatedAt: Date },
  snapshot: Snapshot,
) {
  return createHash("sha256")
    .update(file)
    .update(JSON.stringify({ userId, garden, snapshot }))
    .digest("hex");
}

function decimalKey(value: string) {
  return value
    .replace(/^0+(?=\d)/, "")
    .replace(/(\.\d*?)0+$/, "$1")
    .replace(/\.$/, "");
}

function harvestKey(date: Date, quantity: string, unit: string) {
  return JSON.stringify([calendarDate(date), decimalKey(quantity), unit]);
}

export function planGardenReplacement(incoming: GardenSpreadsheet, snapshot: Snapshot) {
  const oldBeds = new Map(snapshot.beds.map((bed) => [bed.id, bed]));
  const oldPlants = new Map(snapshot.plantings.map((plant) => [plant.id, plant]));
  const retainedBeds = new Set<string>();
  const retainedPlants = new Set<string>();
  const retainedHarvests = new Set<string>();
  const errors: HarvestImportIssue[] = [];
  const harvestsByPlant = new Map<string, (typeof snapshot.harvests)[number][]>();
  const stagesByPlant = new Map<string, (typeof snapshot.milestones)[number][]>();
  for (const row of snapshot.harvests) {
    const own = harvestsByPlant.get(row.plantingId) ?? [];
    own.push(row);
    harvestsByPlant.set(row.plantingId, own);
  }
  for (const row of snapshot.milestones) {
    const own = stagesByPlant.get(row.plantingId) ?? [];
    own.push(row);
    stagesByPlant.set(row.plantingId, own);
  }

  const beds = incoming.beds.map((row) => {
    const current = oldBeds.get(row["Bed ID"]);
    if (current) retainedBeds.add(current.id);
    return { row, current };
  });
  const plants = incoming.plantings.map((row) => {
    const current = oldPlants.get(row["Planting ID"]);
    if (current) {
      retainedPlants.add(current.id);
      for (const stage of stagesByPlant.get(current.id) ?? []) {
        if (!isManualStage(stage.stage)) continue;
        if (
          !stageApplies(stage.stage, {
            cropCategory: row["Crop Type"],
            plantingMethod: row["Started From"],
          })
        ) {
          errors.push({
            row: row.row,
            field: "Crop Type / Started From",
            message: `The retained ${stageName(stage.stage)} stage conflicts with this planting.`,
          });
        } else if (calendarDate(stage.date) < calendarDate(row["Date Planted"])) {
          errors.push({
            row: row.row,
            field: "Date Planted",
            message: `The retained ${stageName(stage.stage)} stage predates this planting date.`,
          });
        }
      }
    }
    const matches = new Map<string, string[]>();
    for (const existing of current ? (harvestsByPlant.get(current.id) ?? []) : []) {
      const key = harvestKey(existing.harvestedAt, existing.yieldQuantity, existing.yieldUnit);
      const available = matches.get(key) ?? [];
      available.push(existing.id);
      matches.set(key, available);
    }
    const additions = row.harvests.filter(([quantity, unit, date]) => {
      const existing = matches.get(harvestKey(date, quantity, unit))?.shift();
      if (existing) retainedHarvests.add(existing);
      return !existing;
    });
    return { row, current, additions };
  });

  const removedBeds = snapshot.beds.filter(({ id }) => !retainedBeds.has(id)).map(({ id }) => id);
  const removedPlantings = snapshot.plantings
    .filter(({ id }) => !retainedPlants.has(id))
    .map(({ id }) => id);
  const removedHarvests = snapshot.harvests
    .filter(({ id }) => !retainedHarvests.has(id))
    .map(({ id }) => id);
  const removedPlantingIds = new Set(removedPlantings);
  const removedHarvestIds = new Set(removedHarvests);
  const removedFileIds = new Set(
    snapshot.photos.flatMap(({ storedFileId, harvestId }) =>
      harvestId && removedHarvestIds.has(harvestId) ? [storedFileId] : [],
    ),
  );
  const folders = new Set(removedPlantings.map(plantingFolder));
  const removedFiles = snapshot.files.filter(({ id, storageObjectKey }) => {
    const end = storageObjectKey.indexOf("/", plantingFolder("").length);
    return (
      removedFileIds.has(id) || (end !== -1 && folders.has(storageObjectKey.slice(0, end + 1)))
    );
  });
  const fileIds = new Set(removedFiles.map(({ id }) => id));
  return {
    beds,
    plants,
    errors,
    removedBeds,
    removedPlantings,
    removedHarvests,
    removedFiles,
    removed: {
      beds: removedBeds.length,
      plantings: removedPlantings.length,
      harvests: removedHarvests.length,
      observations: snapshot.observations.filter(({ plantingId }) =>
        removedPlantingIds.has(plantingId),
      ).length,
      photos: snapshot.photos.filter(({ storedFileId }) => fileIds.has(storedFileId)).length,
    },
  };
}

type Plan = ReturnType<typeof planGardenReplacement>;

export async function writeGardenReplacement(
  tx: Executor,
  gardenId: string,
  userId: string,
  plan: Plan,
) {
  const beds = new Map<string, string>();
  for (const { row, current } of plan.beds) {
    const fields = {
      name: row["Bed Name"],
      gridRows: row["Bed Rows"],
      gridColumns: row["Bed Columns"],
    };
    const description = row["Bed Description"];
    const bed = current
      ? await patchGardenBed(tx, current.id, { ...fields, description: description || null })
      : await insertGardenBed(tx, {
          gardenId,
          ...fields,
          description: description || undefined,
          createdByUserId: userId,
        });
    if (!bed) throw new Error("Could not save the imported garden bed");
    beds.set(row.key, bed.id);
  }

  await removeReportRecords(tx, {
    harvests: plan.removedHarvests,
    plantings: plan.removedPlantings,
  });
  await parkReportPlantings(
    tx,
    plan.plants.flatMap(({ current }) => (current ? [current.id] : [])),
  );
  for (const { row, current, additions } of plan.plants) {
    const gardenBedId = beds.get(row.bedKey);
    if (!gardenBedId) throw new Error("Missing garden bed in the import plan");
    const { row: gridRow, column: gridColumn } = row["Bed Spot"];
    const date = row["Date Finished"];
    const endedAt =
      date && current?.endedAt && calendarDate(current.endedAt) === calendarDate(date)
        ? current.endedAt
        : date;
    const saved = await writeReportPlanting(
      tx,
      {
        gardenBedId,
        cropName: row["Crop Name"],
        variety: row.Variety || null,
        cropCategory: row["Crop Type"],
        plantingMethod: row["Started From"],
        plantedAt: row["Date Planted"],
        gridRow,
        gridColumn,
        status: row.Status,
        endedAt,
        initialQuantity: row.Quantity,
        initialQuantityUnit: row["Quantity Unit"],
        createdByUserId: userId,
      },
      current?.id,
    );
    if (!current) await reachPlanted(tx, saved, userId);
    await followPlantingChange(
      tx,
      saved,
      {
        plantedAt: saved.plantedAt,
        status: saved.status === "completed" ? "completed" : "active",
      },
      userId,
    );
    if (endedAt) await setStageReachedAt(tx, saved.id, "crop_completed", endedAt);
    const harvests: NewHarvest[] = additions.map(([yieldQuantity, yieldUnit, harvestedAt]) => ({
      plantingId: saved.id,
      harvestedAt,
      yieldQuantity,
      yieldUnit,
      recordedByUserId: userId,
    }));
    await insertReportHarvests(tx, harvests);
    await followHarvests(tx, saved.id);
  }
  // Retained plantings may have moved out of these beds.
  await removeReportRecords(tx, { beds: plan.removedBeds });
  await removeStoredFiles(
    tx,
    plan.removedFiles.map(({ id }) => id),
  );
  await removePhotoFiles(plan.removedFiles.map(({ storageObjectKey }) => storageObjectKey));
}
