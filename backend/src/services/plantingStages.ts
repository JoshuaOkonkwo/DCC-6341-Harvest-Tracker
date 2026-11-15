import {
  categoryName,
  isManualStage,
  stageApplies,
  stageName,
  type CropCategory,
  type PlantingMethod,
} from "../lib/growthStages.js";
import { httpError } from "../lib/httpError.js";
import { dayOf, startOfPlantingDay } from "../lib/plantingDay.js";
import type { Executor } from "../repositories/executor.js";
import {
  insertMilestoneIfMissing,
  listMilestonesOfPlanting,
  removeStage,
  setStageReachedAt,
} from "../repositories/milestoneRepository.js";

// The growth stages that follow a planting, kept in step by the planting service in its own
// transaction (docs/data-model.md, Milestone). Marking stages by hand is in milestoneService.ts.

type StagePlanting = {
  id: string;
  plantedAt: Date;
  cropCategory: CropCategory;
  plantingMethod: PlantingMethod;
};

// "Flowering and Fruiting"
function listed(names: string[]) {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

// A new planting has reached the planted stage, on its planting date.
export async function reachPlanted(
  tx: Executor,
  planting: { id: string; plantedAt: Date },
  userId: string,
) {
  await insertMilestoneIfMissing(tx, {
    plantingId: planting.id,
    stage: "planted",
    reachedAt: planting.plantedAt,
    recordedByUserId: userId,
  });
}

// Refuses a change to a planting that its stages don't allow: a category or method that rules out a
// stage it reached, or a planting date after a stage marked by hand.
export async function requireStagesAllow(
  tx: Executor,
  planting: StagePlanting,
  changes: { cropCategory?: CropCategory; plantingMethod?: PlantingMethod; plantedAt?: Date },
) {
  if (
    changes.cropCategory === undefined &&
    changes.plantingMethod === undefined &&
    changes.plantedAt === undefined
  ) {
    return;
  }
  const reached = await listMilestonesOfPlanting(tx, planting.id);
  const after = { ...planting, ...changes };
  const ruledOut = reached.filter((m) => !stageApplies(m.stage, after));
  if (ruledOut.length > 0) {
    const names = ruledOut.map((m) => stageName(m.stage));
    const reason =
      after.plantingMethod === "transplant" && ruledOut.some((m) => m.stage === "sprouted")
        ? "a transplant"
        : categoryName(after.cropCategory);
    throw httpError(
      409,
      `This planting has reached ${listed(names)}, which ${names.length === 1 ? "doesn't" : "don't"} apply to ${reason}. Unmark ${names.length === 1 ? "it" : "them"} first.`,
    );
  }
  if (changes.plantedAt !== undefined) {
    const start = startOfPlantingDay(changes.plantedAt);
    const earlier = reached.find((m) => isManualStage(m.stage) && m.reachedAt.getTime() < start);
    if (earlier) {
      throw httpError(
        409,
        `${stageName(earlier.stage)} was reached on ${dayOf(earlier.reachedAt)}, before that planting date.`,
      );
    }
  }
}

// Keeps the stages that follow the planting in step with it after a change: planted moves with the
// planting date, finishing reaches crop_completed, and reopening removes it.
export async function followPlantingChange(
  tx: Executor,
  planting: { id: string; plantedAt: Date; endedAt: Date | null },
  changes: { plantedAt?: Date; status?: "active" | "completed" },
  userId: string,
) {
  if (changes.plantedAt !== undefined) {
    await setStageReachedAt(tx, planting.id, "planted", changes.plantedAt);
  }
  if (changes.status === "completed" && planting.endedAt) {
    await insertMilestoneIfMissing(tx, {
      plantingId: planting.id,
      stage: "crop_completed",
      reachedAt: planting.endedAt,
      recordedByUserId: userId,
    });
  } else if (changes.status === "active") {
    await removeStage(tx, planting.id, "crop_completed");
  }
}
