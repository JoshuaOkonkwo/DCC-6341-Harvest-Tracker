import type {
  CurrentYield,
  YieldBaseline,
  YieldComparison,
} from "../../../shared/yield-comparison.js";
import { httpError } from "../lib/httpError.js";
import { compatibleUnits, unitChoices, unitKey } from "../lib/statistics.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import * as repository from "../repositories/yieldComparisonRepository.js";
import { requirePlantingCapability } from "./plantingService.js";

const snapshot = { isolationLevel: "repeatable read", accessMode: "read only" } as const;

function viewPlanting(tx: Executor, userId: string, plantingId: string) {
  return requirePlantingCapability(tx, {
    plantingId,
    userId,
    capability: "view",
    denied: "You do not have permission to see this planting.",
  });
}

export function getCurrentYield(
  userId: string,
  plantingId: string,
  selected?: string,
): Promise<CurrentYield> {
  return inTransaction(async (tx) => {
    await viewPlanting(tx, userId, plantingId);
    const units = unitChoices(await repository.recordedYieldUnits(tx, plantingId));
    const unit = selected ? unitKey(selected) : units[0];
    if (selected && !units.includes(unit)) {
      throw httpError(400, "Choose a unit compatible with the current yield.");
    }
    const current = unit
      ? await repository.currentYield(tx, plantingId, unit)
      : { quantity: null, excludedCount: 0 };
    return {
      unit: unit ?? null,
      units,
      baselineUnits: unit ? unitChoices([{ unit, count: 1 }], unit) : [],
      current,
    };
  }, snapshot);
}

export function listPreviousYields(
  userId: string,
  plantingId: string,
  page: { limit: number; after?: PageCursor },
) {
  return inTransaction(async (tx) => {
    const { planting } = await viewPlanting(tx, userId, plantingId);
    return repository.listHistoricalYields(tx, userId, planting, page);
  }, snapshot);
}

export function calculateYieldComparison(
  userId: string,
  plantingId: string,
  input: { unit: string; baseline: YieldBaseline },
): Promise<YieldComparison> {
  return inTransaction(async (tx) => {
    const { planting } = await viewPlanting(tx, userId, plantingId);
    const unit = unitKey(input.unit);
    const { baseline } = input;
    if (baseline.kind === "historical") {
      if (!(await repository.isHistoricalYield(tx, userId, planting, baseline.plantingId))) {
        throw httpError(404, "Historical planting with recorded yield not found.");
      }
    } else if (!compatibleUnits(unit, baseline.unit)) {
      throw httpError(400, "Choose a baseline unit compatible with the current yield unit.");
    }

    const result = await repository.compareYieldTotals(tx, plantingId, unit, baseline);
    if (result.current.quantity === null) {
      throw httpError(400, "No current harvests are recorded in compatible units.");
    }
    if (result.difference === null) {
      throw httpError(400, "The historical planting has no harvests in compatible units.");
    }
    return { ...result, unit, difference: result.difference };
  }, snapshot);
}
