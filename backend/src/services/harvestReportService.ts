import type { HarvestImportIssue, HarvestImportResult } from "../../../shared/harvest-reports.js";
import { readHarvestReport, writeHarvestReport } from "../lib/harvestReportFile.js";
import {
  calendarDate,
  calendarSeason,
  MAX_EXPORT_HARVESTS,
  MAX_HARVEST_GROUPS,
  MAX_REPORT_ROWS,
  type GardenSpreadsheet,
  type HarvestExportQuery,
  type HarvestImportQuery,
} from "../lib/harvestReportRows.js";
import { httpError } from "../lib/httpError.js";
import { LIMIT_MESSAGES, LIMITS } from "../lib/limits.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import { insertGarden } from "../repositories/gardenRepository.js";
import {
  lockReportGarden,
  readExportHarvests,
  readReportBeds,
  readReportPlantings,
  reportGardenIsVisible,
} from "../repositories/harvestReportRepository.js";
import { requireGardenCapability } from "./gardenAccess.js";
import { requireRoomForGarden } from "./limits.js";
import {
  emptyReportSnapshot,
  gardenReportSnapshot,
  planGardenReplacement,
  replacementConfirmation,
  writeGardenReplacement,
} from "./harvestReportReplacement.js";

const dayMs = 24 * 60 * 60 * 1000;
const cropTypes = { fruiting: "Fruiting", root: "Root", leafy_green: "Leafy Greens" };
const statuses = { active: "Active", planned: "Planned", completed: "Completed" };

async function requireReportAccess(
  tx: Executor,
  userId: string,
  gardenId: string,
  capability: "view" | "edit_garden" = "view",
) {
  if (!(await reportGardenIsVisible(tx, userId, gardenId))) {
    throw httpError(404, "Garden not found.");
  }
  return requireGardenCapability(tx, {
    userId,
    gardenId,
    capability,
    denied: "You can't replace this garden.",
  });
}

export function harvestReportAccess(userId: string, gardenId: string) {
  return inTransaction(async (tx) => {
    const { garden, capabilities } = await requireReportAccess(tx, userId, gardenId);
    return { gardenName: garden.name, canReplace: capabilities.includes("edit_garden") };
  });
}

export async function exportHarvestReport(userId: string, query: HarvestExportQuery) {
  const data = await inTransaction(
    async (tx) => {
      const { garden } = await requireReportAccess(tx, userId, query.gardenId);
      const period = { start: new Date(query.from), end: new Date(Date.parse(query.to) + dayMs) };
      const beds = await readReportBeds(tx, garden.id);
      const plantings = await readReportPlantings(tx, garden.id, { period });
      if (beds.length > MAX_REPORT_ROWS || plantings.length > MAX_REPORT_ROWS) {
        throw httpError(
          400,
          `Reports support up to ${MAX_REPORT_ROWS} beds and plantings each. Choose a shorter planting date range if there are too many plantings.`,
        );
      }
      const harvests = await readExportHarvests(
        tx,
        plantings.map(({ id }) => id),
      );
      if (harvests.length > MAX_EXPORT_HARVESTS) {
        throw httpError(
          400,
          "This report contains too many harvests. Choose a shorter planting date range.",
        );
      }
      return { garden, beds, plantings, harvests };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  const bedNames = new Map(data.beds.map(({ id, name }) => [id, name]));
  const ownHarvests = new Map<string, (typeof data.harvests)[number][]>();
  let harvestGroups = 1;
  for (const row of data.harvests) {
    const own = ownHarvests.get(row.plantingId) ?? [];
    own.push(row);
    ownHarvests.set(row.plantingId, own);
    harvestGroups = Math.max(harvestGroups, own.length);
  }
  if (harvestGroups > MAX_HARVEST_GROUPS) {
    throw httpError(
      400,
      `A planting in this report has more than ${MAX_HARVEST_GROUPS} harvests. Choose a date range that excludes that planting.`,
    );
  }
  const plantings = data.plantings.map((row) => [
    row.id,
    calendarSeason(row.plantedAt),
    calendarDate(row.plantedAt),
    row.cropName,
    row.variety ?? "",
    cropTypes[row.cropCategory],
    row.plantingMethod === "seed" ? "Seed" : "Transplant",
    row.initialQuantity,
    row.initialQuantityUnit,
    bedNames.get(row.gardenBedId) ?? "",
    row.gardenBedId,
    `${String.fromCharCode(64 + row.gridRow)}${row.gridColumn}`,
    statuses[row.status],
    row.endedAt ? calendarDate(row.endedAt) : "",
    ...(ownHarvests.get(row.id) ?? []).flatMap((h) => [
      h.yieldQuantity,
      h.yieldUnit,
      calendarDate(h.harvestedAt),
    ]),
  ]);
  const beds = data.beds.map((row) => [
    row.id,
    row.name,
    row.description ?? "",
    String(row.gridRows),
    String(row.gridColumns),
  ]);
  return writeHarvestReport(query.format, data.garden.name, query, plantings, beds, harvestGroups);
}

export async function importHarvestReport(
  userId: string,
  query: HarvestImportQuery,
  file: Buffer,
  commit: boolean,
): Promise<HarvestImportResult> {
  if (query.mode === "replace") {
    await inTransaction((tx) => requireReportAccess(tx, userId, query.gardenId, "edit_garden"));
    if (commit && !query.confirmation) {
      throw httpError(409, "Preview and confirm the replacement first.");
    }
  }
  const incoming = await readHarvestReport(file, query.format);
  return inTransaction(async (tx) => {
    if (query.mode !== "replace") await requireRoomForGarden(tx, { userId });
    let gardenName = incoming.name;
    let snapshot = emptyReportSnapshot();
    let confirmation = null;
    if (query.mode === "replace") {
      if (commit) await lockReportGarden(tx, query.gardenId);
      const { garden } = await requireReportAccess(tx, userId, query.gardenId, "edit_garden");
      gardenName = garden.name;
      snapshot = await gardenReportSnapshot(tx, garden.id, commit);
      if (commit) await requireReportAccess(tx, userId, garden.id, "edit_garden");
      confirmation = replacementConfirmation(
        file,
        userId,
        { id: garden.id, updatedAt: garden.updatedAt },
        snapshot,
      );
      if (commit && query.confirmation !== confirmation) {
        throw httpError(
          409,
          "This garden or spreadsheet changed after preview. Preview the replacement again.",
        );
      }
    }
    const plan = planGardenReplacement(incoming, snapshot);
    const errors = [...incoming.errors, ...plan.errors, ...limitIssues(incoming)].sort(
      (a, b) => a.row - b.row,
    );
    const result: HarvestImportResult = {
      gardenId: null,
      gardenName,
      errors,
      incoming: {
        beds: incoming.beds.length,
        plantings: incoming.plantings.length,
        harvests: incoming.plantings.reduce((count, row) => count + row.harvests.length, 0),
      },
      removed: plan.removed,
      confirmation: errors.length || commit ? null : confirmation,
    };
    if (!commit || errors.length) return result;

    const gardenId =
      query.mode === "replace"
        ? query.gardenId
        : (
            await insertGarden(tx, {
              name: gardenName,
              ownerUserId: userId,
              createdByUserId: userId,
            })
          ).id;
    await writeGardenReplacement(tx, gardenId, userId, plan);
    return { ...result, gardenId };
  });
}

// A spreadsheet can't hold more than the app allows (see lib/limits.ts). Each is reported on the
// first row past the limit, so the whole file is refused rather than imported in part.
function limitIssues(incoming: GardenSpreadsheet): HarvestImportIssue[] {
  const issues: HarvestImportIssue[] = [];
  const extraBed = incoming.beds[LIMITS.bedsPerGarden];
  if (extraBed) issues.push({ row: extraBed.row, field: "Row", message: LIMIT_MESSAGES.beds });
  const perBed = new Map<string, number>();
  for (const planting of incoming.plantings) {
    const count = (perBed.get(planting.bedKey) ?? 0) + 1;
    perBed.set(planting.bedKey, count);
    if (count === LIMITS.plantingsPerBed + 1) {
      issues.push({ row: planting.row, field: "Row", message: LIMIT_MESSAGES.plantings });
    }
    if (planting.harvests.length > LIMITS.recordsPerPlanting) {
      issues.push({ row: planting.row, field: "Row", message: LIMIT_MESSAGES.harvests });
    }
  }
  return issues;
}
