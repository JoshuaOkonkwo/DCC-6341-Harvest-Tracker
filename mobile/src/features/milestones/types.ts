// A planting's growth stages (docs/data-model.md, Milestone; docs/api.md, Milestones).

export type GrowthStage =
  | "planted"
  | "sprouted"
  | "true_leaves"
  | "growing"
  | "flowering"
  | "fruiting"
  | "first_harvest"
  | "continued_harvest"
  | "crop_completed";

// A stage the planting reached.
export type Milestone = {
  id: string;
  stage: GrowthStage;
  reachedAt: string;
  recordedByUserId: string;
  createdAt: string;
};

// A stage that applies to a planting, with its milestone once reached.
export type StageState = { stage: GrowthStage; markedByHand: boolean; milestone: Milestone | null };

// The stages that apply to a planting, in order, and the latest one the signed-in person hasn't
// seen the congratulation for yet.
export type PlantingStages = {
  stages: StageState[];
  celebrate: Milestone | null;
};
