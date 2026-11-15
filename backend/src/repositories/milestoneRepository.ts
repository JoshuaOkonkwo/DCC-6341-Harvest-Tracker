import { and, asc, eq, getTableColumns, notExists } from "drizzle-orm";
import { gardenBed, milestone, milestoneView, planting } from "../db/schema/index.js";
import type { GrowthStage } from "../lib/growthStages.js";
import type { Executor } from "./executor.js";

export type NewMilestone = {
  plantingId: string;
  stage: GrowthStage;
  reachedAt: Date;
  recordedByUserId: string;
};

// What a milestone looks like in a response.
const milestoneColumns = {
  id: milestone.id,
  stage: milestone.stage,
  reachedAt: milestone.reachedAt,
  recordedByUserId: milestone.recordedByUserId,
  createdAt: milestone.createdAt,
};

export type Milestone = {
  id: string;
  stage: GrowthStage;
  reachedAt: Date;
  recordedByUserId: string;
  createdAt: Date;
};

const STAGE_UNIQUE = "milestone_planting_id_stage_unique";

// Whether Postgres refused a milestone because the planting already reached that stage. Two people
// can mark the same stage at once, so checking first isn't enough. Drizzle puts the Postgres error on
// the cause.
export function isStageAlreadyReached(error: unknown) {
  const cause = (error as { cause?: { code?: string; constraint_name?: string } }).cause;
  return cause?.code === "23505" && cause.constraint_name === STAGE_UNIQUE;
}

// Holds the planting until the transaction ends, so two stages marked at once are checked against
// each other's dates.
export async function lockPlanting(executor: Executor, plantingId: string) {
  await executor
    .select({ id: planting.id })
    .from(planting)
    .where(eq(planting.id, plantingId))
    .for("update");
}

// A planting's milestones in stage order, which is the order of the growth_stage enum.
export async function listMilestonesOfPlanting(
  executor: Executor,
  plantingId: string,
): Promise<Milestone[]> {
  return executor
    .select(milestoneColumns)
    .from(milestone)
    .where(eq(milestone.plantingId, plantingId))
    .orderBy(asc(milestone.stage));
}

// The planting's milestones this person hasn't seen the congratulation for, in stage order.
export async function listUnseenMilestones(
  executor: Executor,
  plantingId: string,
  userId: string,
): Promise<Milestone[]> {
  return executor
    .select(milestoneColumns)
    .from(milestone)
    .where(
      and(
        eq(milestone.plantingId, plantingId),
        notExists(
          executor
            .select({ milestoneId: milestoneView.milestoneId })
            .from(milestoneView)
            .where(
              and(eq(milestoneView.milestoneId, milestone.id), eq(milestoneView.userId, userId)),
            ),
        ),
      ),
    )
    .orderBy(asc(milestone.stage));
}

// Saves several milestones in one statement, so they're all saved or, if one stage was already
// reached, none are.
export async function insertMilestones(
  executor: Executor,
  inputs: NewMilestone[],
): Promise<Milestone[]> {
  if (inputs.length === 0) return [];
  return executor.insert(milestone).values(inputs).returning(milestoneColumns);
}

// For stages reached automatically: a stage already reached is left as it is.
export async function insertMilestoneIfMissing(executor: Executor, input: NewMilestone) {
  await executor.insert(milestone).values(input).onConflictDoNothing();
}

// A milestone, with the garden it is in, since access is decided on the garden.
export async function findMilestoneWithGarden(executor: Executor, milestoneId: string) {
  const [found] = await executor
    .select({ milestone: getTableColumns(milestone), gardenId: gardenBed.gardenId })
    .from(milestone)
    .innerJoin(planting, eq(milestone.plantingId, planting.id))
    .innerJoin(gardenBed, eq(planting.gardenBedId, gardenBed.id))
    .where(eq(milestone.id, milestoneId));
  return found;
}

// Returns whether there was a milestone to delete. Its views go with it (ON DELETE CASCADE).
export async function removeMilestone(executor: Executor, milestoneId: string) {
  const deleted = await executor
    .delete(milestone)
    .where(eq(milestone.id, milestoneId))
    .returning({ id: milestone.id });
  return deleted.length > 0;
}

// For stages that follow other records, such as the harvest stages: reaches the stage, or moves it to
// the new date and person if it was already reached. The milestone itself stays, so whoever has seen
// it isn't congratulated again.
export async function setAutomaticStage(executor: Executor, input: NewMilestone) {
  await executor
    .insert(milestone)
    .values(input)
    .onConflictDoUpdate({
      target: [milestone.plantingId, milestone.stage],
      set: { reachedAt: input.reachedAt, recordedByUserId: input.recordedByUserId },
    });
}

export async function removeStage(executor: Executor, plantingId: string, stage: GrowthStage) {
  await executor
    .delete(milestone)
    .where(and(eq(milestone.plantingId, plantingId), eq(milestone.stage, stage)));
}

export async function setStageReachedAt(
  executor: Executor,
  plantingId: string,
  stage: GrowthStage,
  reachedAt: Date,
) {
  await executor
    .update(milestone)
    .set({ reachedAt })
    .where(and(eq(milestone.plantingId, plantingId), eq(milestone.stage, stage)));
}

// Records that this person has seen these milestones. Seeing one again changes nothing.
export async function recordViews(executor: Executor, milestoneIds: string[], userId: string) {
  if (milestoneIds.length === 0) return;
  await executor
    .insert(milestoneView)
    .values(milestoneIds.map((milestoneId) => ({ milestoneId, userId })))
    .onConflictDoNothing();
}
