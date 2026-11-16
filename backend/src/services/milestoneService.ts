import {
  categoryName,
  isManualStage,
  stageApplies,
  stageName,
  stageOrder,
  stagesFor,
  type CropCategory,
  type GrowthStage,
  type PlantingMethod,
} from "../lib/growthStages.js";
import { httpError } from "../lib/httpError.js";
import { dayOf, isInFuture, startOfPlantingDay } from "../lib/plantingDay.js";
import { inTransaction } from "../repositories/executor.js";
import {
  findMilestoneWithGarden,
  insertMilestones,
  isStageAlreadyReached,
  listMilestonesOfPlanting,
  listUnseenMilestones,
  lockPlanting,
  recordViews,
  removeMilestone,
  type Milestone,
} from "../repositories/milestoneRepository.js";
import { requireGardenCapability } from "./gardenAccess.js";
import { requirePlantingCapability } from "./plantingService.js";

// A planting's growth stages (docs/data-model.md, Milestone). People mark the stages they see; the
// rest follow the planting (planted, crop_completed) and its harvests (see plantingStages.ts).

// What a request to mark a stage carries, after validation. reachedAt is an ISO date-time.
export type MarkStageInput = { stage: GrowthStage; reachedAt: string };

type StagePlanting = {
  id: string;
  plantedAt: Date;
  cropCategory: CropCategory;
  plantingMethod: PlantingMethod;
};

const MILESTONE_NOT_FOUND = "Milestone not found.";
const INVALID = "Invalid milestone details";

// Why a stage reached automatically can't be marked or unmarked by hand.
const AUTOMATIC_REASON: Partial<Record<GrowthStage, string>> = {
  planted: "Planted is reached when the planting is added.",
  first_harvest: "First harvest is reached by recording a harvest.",
  continued_harvest: "Continued harvest is reached by recording a second harvest.",
  crop_completed: "Crop completed is reached by finishing the planting.",
};

function automaticReason(stage: GrowthStage) {
  return AUTOMATIC_REASON[stage] ?? `${stageName(stage)} is reached automatically.`;
}

// Why a stage doesn't apply to a planting, such as "Flowering doesn't apply to root crops."
function notApplicableReason(stage: GrowthStage, planting: StagePlanting) {
  if (stage === "sprouted" && planting.plantingMethod === "transplant") {
    return "A transplant doesn't sprout.";
  }
  return `${stageName(stage)} doesn't apply to ${categoryName(planting.cropCategory)}.`;
}

// A stage's date can't be in the future or before the planting's day, and it sits between the
// stages around it, so the stages a planting reached are in order in time too. Planted is dated
// noon of the planting day, so that day's start is used instead.
function requireInOrder(
  planting: StagePlanting,
  stage: GrowthStage,
  reachedAt: Date,
  reached: Milestone[],
) {
  if (isInFuture(reachedAt)) throw httpError(400, `${INVALID}: reachedAt: Can't be in the future`);
  if (reachedAt.getTime() < startOfPlantingDay(planting.plantedAt)) {
    throw httpError(
      400,
      `${INVALID}: reachedAt: Can't be before the planting date (${dayOf(planting.plantedAt)})`,
    );
  }
  const order = stageOrder(stage);
  // Reached stages are in order in time, so the nearest stage on each side is the one to name.
  const others = reached.filter((m) => m.stage !== "planted");
  const before = others.filter((m) => stageOrder(m.stage) < order).at(-1);
  const after = others.find((m) => stageOrder(m.stage) > order);
  for (const other of [before, after]) {
    if (!other) continue;
    const earlier = stageOrder(other.stage) < order;
    if (earlier ? reachedAt < other.reachedAt : reachedAt > other.reachedAt) {
      throw httpError(
        400,
        `${INVALID}: reachedAt: Can't be ${earlier ? "before" : "after"} ${stageName(other.stage)} (reached ${dayOf(other.reachedAt)})`,
      );
    }
  }
}

// The stages that apply to the planting, in order, each with its milestone if reached, and the
// latest milestone the caller hasn't seen, for the app to celebrate.
export async function listMilestones(userId: string, plantingId: string) {
  return inTransaction(async (tx) => {
    const { planting } = await requirePlantingCapability(tx, {
      plantingId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this planting.",
    });
    const reached = await listMilestonesOfPlanting(tx, plantingId);
    const unseen = await listUnseenMilestones(tx, plantingId, userId);
    return {
      stages: stagesFor(planting).map((stage) => ({
        stage,
        markedByHand: isManualStage(stage),
        milestone: reached.find((m) => m.stage === stage) ?? null,
      })),
      celebrate: unseen.at(-1) ?? null,
    };
  });
}

// The stages marked by hand that a plant must have gone through to reach this one and that the
// planting hasn't reached: those after the last stage it did reach, and before this one. Stages that
// don't apply to the planting are left out, so a transplant never gets sprouted.
function stagesLeadingUpTo(planting: StagePlanting, stage: GrowthStage, reached: Milestone[]) {
  const order = stageOrder(stage);
  const lastBefore = Math.max(
    -1,
    ...reached.map((m) => stageOrder(m.stage)).filter((other) => other < order),
  );
  return stagesFor(planting).filter(
    (s) => isManualStage(s) && stageOrder(s) > lastBefore && stageOrder(s) < order,
  );
}

// Marks a stage the planting reached, and the stages leading up to it that it hadn't, on the same
// date, with the caller as who recorded them. They see the stage's congratulation straight away, so
// all of them are recorded as seen for them; everyone else is congratulated on the stage itself,
// the latest. Answers with the stage's milestone.
export async function markStage(userId: string, plantingId: string, input: MarkStageInput) {
  const reachedAt = new Date(input.reachedAt);
  return inTransaction(async (tx) => {
    const { planting } = await requirePlantingCapability(tx, {
      plantingId,
      userId,
      capability: "add_milestone",
      denied: "You do not have permission to mark growth stages on this planting.",
    });
    if (!isManualStage(input.stage)) throw httpError(400, automaticReason(input.stage));
    if (!stageApplies(input.stage, planting)) {
      throw httpError(400, notApplicableReason(input.stage, planting));
    }
    await lockPlanting(tx, plantingId);
    const reached = await listMilestonesOfPlanting(tx, plantingId);
    if (reached.some((m) => m.stage === input.stage)) {
      throw httpError(409, `This planting already reached ${stageName(input.stage)}.`);
    }
    requireInOrder(planting, input.stage, reachedAt, reached);
    let created: Milestone[];
    try {
      created = await insertMilestones(
        tx,
        [...stagesLeadingUpTo(planting, input.stage, reached), input.stage].map((stage) => ({
          plantingId,
          stage,
          reachedAt,
          recordedByUserId: userId,
        })),
      );
    } catch (error) {
      if (isStageAlreadyReached(error)) {
        throw httpError(409, `This planting already reached ${stageName(input.stage)}.`);
      }
      throw error;
    }
    await recordViews(
      tx,
      created.map((m) => m.id),
      userId,
    );
    const marked = created.find((m) => m.stage === input.stage);
    if (!marked) throw new Error("Failed to mark growth stage");
    return marked;
  });
}

// Unmarks a stage marked by mistake, and every later stage marked by hand, since a plant can't have
// reached those without it. Stages reached automatically follow their records instead.
export async function unmarkMilestone(userId: string, milestoneId: string) {
  return inTransaction(async (tx) => {
    const found = await findMilestoneWithGarden(tx, milestoneId);
    if (!found) throw httpError(404, MILESTONE_NOT_FOUND);
    await requireGardenCapability(tx, {
      gardenId: found.gardenId,
      userId,
      capability: "add_milestone",
      denied: "You do not have permission to unmark growth stages on this planting.",
      notFound: MILESTONE_NOT_FOUND,
    });
    if (!isManualStage(found.milestone.stage)) {
      throw httpError(409, `${automaticReason(found.milestone.stage)} It can't be unmarked.`);
    }
    await lockPlanting(tx, found.milestone.plantingId);
    const order = stageOrder(found.milestone.stage);
    const later = (await listMilestonesOfPlanting(tx, found.milestone.plantingId)).filter(
      (m) => isManualStage(m.stage) && stageOrder(m.stage) > order,
    );
    if (!(await removeMilestone(tx, milestoneId))) throw httpError(404, MILESTONE_NOT_FOUND);
    for (const m of later) await removeMilestone(tx, m.id);
  });
}

// Records that the caller has seen every milestone the planting has, so none pops up again.
export async function recordMilestoneViews(userId: string, plantingId: string) {
  await inTransaction(async (tx) => {
    await requirePlantingCapability(tx, {
      plantingId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this planting.",
    });
    const reached = await listMilestonesOfPlanting(tx, plantingId);
    await recordViews(
      tx,
      reached.map((m) => m.id),
      userId,
    );
  });
}
