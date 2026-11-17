import {
  categoryName,
  isManualStage,
  stageApplies,
  stageName,
  stageOrder,
  stagesLeadingUpTo,
  type CropCategory,
  type PlantingMethod,
} from "../lib/growthStages.js";
import { httpError } from "../lib/httpError.js";
import { dayOf, startOfPlantingDay } from "../lib/plantingDay.js";
import type { Executor } from "../repositories/executor.js";
import { listEarliestHarvests } from "../repositories/harvestRepository.js";
import { findPlantingWithGarden } from "../repositories/plantingRepository.js";
import {
  insertMilestoneIfMissing,
  insertMilestones,
  listMilestonesOfPlanting,
  lockPlanting,
  removeStage,
  setAutomaticStage,
  setStageReachedAt,
} from "../repositories/milestoneRepository.js";

// The growth stages that follow a planting and its harvests, kept in step by the planting and harvest
// services in their own transactions (docs/data-model.md, Milestone). Marking stages by hand is in milestoneService.ts.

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

// Refuses a change to a planting that its stages and harvests don't allow: a category or method that
// rules out a stage marked by hand, or a planting date after such a stage or after its first harvest.
// Stages reached automatically follow the change instead: see followPlantingChange and followHarvests.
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
  const ruledOut = reached.filter((m) => isManualStage(m.stage) && !stageApplies(m.stage, after));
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
    // Harvests and plantings are both calendar days, so a harvest on the new planting day is fine.
    const [firstHarvest] = await listEarliestHarvests(tx, planting.id, 1);
    if (firstHarvest && dayOf(firstHarvest.harvestedAt) < dayOf(changes.plantedAt)) {
      throw httpError(
        409,
        `A harvest was recorded on ${dayOf(firstHarvest.harvestedAt)}, before that planting date.`,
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

// Keeps the harvest stages in step with the planting's harvests, after one is recorded, re-dated, or
// deleted: first_harvest is dated by the earliest harvest and continued_harvest, where it applies, by
// the second, each recorded by whoever recorded that harvest. Without enough harvests the stage goes.
// Stage order never refuses a harvest. The planting is locked first, so two harvests recorded at once
// can't both believe they are the first. Called after the harvest is saved, changed, or deleted.
//
// A plant that's harvested went through the stages before it, so while it has harvests, the stages
// marked by hand leading up to first_harvest that it hasn't reached are marked, dated by the first
// harvest and recorded by whoever recorded it, as marking a later stage by hand does. That's when
// first_harvest is reached, and again when a new crop type brings in stages, such as a harvested
// leafy green becoming a fruiting crop: they couldn't be marked by hand, between stages already
// reached. They stay when the harvest is re-dated or deleted, and can't be unmarked while the
// planting has harvests (see unmarkMilestone). A harvest dated before a stage marked by hand isn't
// refused, so they're dated by that stage instead when it's later, to stay in order after it.
export async function followHarvests(tx: Executor, plantingId: string) {
  await lockPlanting(tx, plantingId);
  // Read after the lock, so a change to the planting's category made meanwhile is seen.
  const found = await findPlantingWithGarden(tx, plantingId);
  if (!found) return;
  const { planting } = found;
  const [first, second] = await listEarliestHarvests(tx, planting.id, 2);
  const milestones = await listMilestonesOfPlanting(tx, planting.id);
  const reached = milestones.map((m) => m.stage);
  if (first) {
    // In stage order, so the last before first_harvest is the one the filled stages come after.
    const lastBefore = milestones
      .filter((m) => stageOrder(m.stage) < stageOrder("first_harvest"))
      .at(-1);
    const reachedAt =
      lastBefore && lastBefore.reachedAt > first.harvestedAt
        ? lastBefore.reachedAt
        : first.harvestedAt;
    await insertMilestones(
      tx,
      stagesLeadingUpTo(planting, "first_harvest", reached).map((stage) => ({
        plantingId: planting.id,
        stage,
        reachedAt,
        recordedByUserId: first.recordedByUserId,
      })),
    );
  }
  const stages = [
    ["first_harvest", first],
    ["continued_harvest", stageApplies("continued_harvest", planting) ? second : undefined],
  ] as const;
  for (const [stage, reachedBy] of stages) {
    if (reachedBy) {
      await setAutomaticStage(tx, {
        plantingId: planting.id,
        stage,
        reachedAt: reachedBy.harvestedAt,
        recordedByUserId: reachedBy.recordedByUserId,
      });
    } else {
      await removeStage(tx, planting.id, stage);
    }
  }
}
