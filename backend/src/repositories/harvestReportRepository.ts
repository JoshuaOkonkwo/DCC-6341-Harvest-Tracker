import { and, asc, eq, getTableColumns, gte, inArray, lt, or, sql } from "drizzle-orm";
import {
  garden,
  gardenBed,
  growthObservation,
  harvest,
  milestone,
  photo,
  planting,
} from "../db/schema/index.js";
import { MAX_EXPORT_HARVESTS, MAX_REPORT_ROWS } from "../lib/harvestReportRows.js";
import type { Executor } from "./executor.js";
import { visibleGardenIds } from "./gardenRepository.js";
import type { NewHarvest } from "./harvestRepository.js";
import type { NewPlanting } from "./plantingRepository.js";

export const MAX_REPLACEMENT_RECORDS = 20_000;

export async function reportGardenIsVisible(tx: Executor, userId: string, gardenId: string) {
  const [found] = await tx
    .select({ id: garden.id })
    .from(garden)
    .where(and(eq(garden.id, gardenId), inArray(garden.id, visibleGardenIds(tx, userId))));
  return Boolean(found);
}

export async function lockReportGarden(tx: Executor, gardenId: string) {
  await tx.select({ id: garden.id }).from(garden).where(eq(garden.id, gardenId)).for("update");
}

export function readReportBeds(tx: Executor, gardenId: string, lock = false) {
  const query = tx
    .select()
    .from(gardenBed)
    .where(eq(gardenBed.gardenId, gardenId))
    .orderBy(asc(gardenBed.id))
    .limit(MAX_REPLACEMENT_RECORDS + 1);
  return lock ? query.for("update") : query;
}

export function readReportPlantings(
  tx: Executor,
  gardenId: string,
  options: { period?: { start: Date; end: Date }; lock?: boolean } = {},
) {
  const { period, lock } = options;
  const query = tx
    .select(getTableColumns(planting))
    .from(planting)
    .innerJoin(gardenBed, eq(planting.gardenBedId, gardenBed.id))
    .where(
      and(
        eq(gardenBed.gardenId, gardenId),
        period
          ? and(gte(planting.plantedAt, period.start), lt(planting.plantedAt, period.end))
          : undefined,
      ),
    )
    .orderBy(...(period ? [asc(planting.plantedAt), asc(planting.id)] : [asc(planting.id)]))
    .limit((period ? MAX_REPORT_ROWS : MAX_REPLACEMENT_RECORDS) + 1);
  return lock ? query.for("update", { of: planting }) : query;
}

export function readExportHarvests(tx: Executor, plantingIds: string[]) {
  if (!plantingIds.length) return [];
  const ranked = tx
    .select({
      id: harvest.id,
      plantingId: harvest.plantingId,
      harvestedAt: harvest.harvestedAt,
      yieldQuantity: harvest.yieldQuantity,
      yieldUnit: harvest.yieldUnit,
      cropCategory: planting.cropCategory,
      position: sql<number>`row_number() over (
      partition by ${harvest.plantingId}
      order by ${harvest.harvestedAt}, ${harvest.createdAt}, ${harvest.id}
    )`.as("position"),
    })
    .from(harvest)
    .innerJoin(planting, eq(harvest.plantingId, planting.id))
    .where(inArray(harvest.plantingId, plantingIds))
    .as("ranked");
  return tx
    .select()
    .from(ranked)
    .where(or(eq(ranked.position, 1), eq(ranked.cropCategory, "fruiting")))
    .orderBy(asc(ranked.plantingId), asc(ranked.position))
    .limit(MAX_EXPORT_HARVESTS + 1);
}

export function readExistingHarvests(tx: Executor, ids: string[], lock: boolean) {
  if (!ids.length) return [];
  const query = tx
    .select()
    .from(harvest)
    .where(inArray(harvest.plantingId, ids))
    .orderBy(
      asc(harvest.plantingId),
      asc(harvest.harvestedAt),
      asc(harvest.createdAt),
      asc(harvest.id),
    )
    .limit(MAX_REPLACEMENT_RECORDS + 1);
  return lock ? query.for("update") : query;
}

export function readReportObservations(tx: Executor, ids: string[]) {
  if (!ids.length) return [];
  return tx
    .select({
      id: growthObservation.id,
      plantingId: growthObservation.plantingId,
      updatedAt: growthObservation.updatedAt,
    })
    .from(growthObservation)
    .where(inArray(growthObservation.plantingId, ids))
    .orderBy(asc(growthObservation.id))
    .limit(MAX_REPLACEMENT_RECORDS + 1);
}

export function readReportMilestones(tx: Executor, ids: string[]) {
  if (!ids.length) return [];
  return tx
    .select({
      id: milestone.id,
      plantingId: milestone.plantingId,
      stage: milestone.stage,
      date: milestone.reachedAt,
    })
    .from(milestone)
    .where(inArray(milestone.plantingId, ids))
    .orderBy(asc(milestone.id))
    .limit(MAX_REPLACEMENT_RECORDS + 1);
}

export function readReportPhotos(tx: Executor, fileIds: string[]) {
  if (!fileIds.length) return [];
  return tx
    .select({
      id: photo.id,
      storedFileId: photo.storedFileId,
      harvestId: photo.harvestId,
      caption: photo.caption,
    })
    .from(photo)
    .where(inArray(photo.storedFileId, fileIds))
    .orderBy(asc(photo.id));
}

type ReportPlantingFields = NewPlanting & {
  status: "active" | "planned" | "completed";
  endedAt: Date | null;
};

export async function parkReportPlantings(tx: Executor, ids: string[]) {
  if (!ids.length) return;
  // All retained rows are locked. Move them to unique out-of-grid spots to support swaps.
  const positions = tx
    .select({
      id: planting.id,
      spot: sql<number>`100000 + row_number() over (order by ${planting.id})`.as("spot"),
    })
    .from(planting)
    .where(inArray(planting.id, ids))
    .as("positions");
  await tx
    .update(planting)
    .set({ gridRow: sql`${positions.spot}::int`, gridColumn: 1 })
    .from(positions)
    .where(eq(planting.id, positions.id));
}

export async function writeReportPlanting(tx: Executor, fields: ReportPlantingFields, id?: string) {
  const { createdByUserId, ...changes } = fields;
  const [saved] = id
    ? await tx.update(planting).set(changes).where(eq(planting.id, id)).returning()
    : await tx
        .insert(planting)
        .values({ ...changes, createdByUserId })
        .returning();
  if (!saved) throw new Error("Could not save the imported planting");
  return saved;
}

export async function insertReportHarvests(tx: Executor, rows: NewHarvest[]) {
  if (rows.length) await tx.insert(harvest).values(rows);
}

export async function removeReportRecords(
  tx: Executor,
  ids: { beds?: string[]; plantings?: string[]; harvests?: string[] },
) {
  if (ids.harvests?.length) await tx.delete(harvest).where(inArray(harvest.id, ids.harvests));
  if (ids.plantings?.length) await tx.delete(planting).where(inArray(planting.id, ids.plantings));
  if (ids.beds?.length) await tx.delete(gardenBed).where(inArray(gardenBed.id, ids.beds));
}
