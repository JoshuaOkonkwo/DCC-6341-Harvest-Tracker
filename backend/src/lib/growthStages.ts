import { growthStage } from "../db/schema/milestone.js";

// The growth stages and which of them apply to a planting (docs/data-model.md, Milestone).

export type GrowthStage = (typeof growthStage.enumValues)[number];
export type CropCategory = "leafy_green" | "fruiting" | "root";
export type PlantingMethod = "seed" | "transplant";

// In the order a plant goes through them.
export const GROWTH_STAGES = growthStage.enumValues;

// The stages people mark when they see them. The rest follow the planting and its harvests.
export const MANUAL_STAGES = [
  "sprouted",
  "true_leaves",
  "growing",
  "flowering",
  "fruiting",
] as const satisfies readonly GrowthStage[];

export type ManualStage = (typeof MANUAL_STAGES)[number];

export function isManualStage(stage: GrowthStage): stage is ManualStage {
  return (MANUAL_STAGES as readonly GrowthStage[]).includes(stage);
}

// Leafy greens and root crops don't flower or fruit for the gardener, and a root crop is harvested
// once, which ends it. A transplant was already growing, so it doesn't sprout.
const NOT_FOR_CATEGORY: Record<CropCategory, readonly GrowthStage[]> = {
  leafy_green: ["flowering", "fruiting"],
  fruiting: [],
  root: ["flowering", "fruiting", "continued_harvest"],
};

export function stageApplies(
  stage: GrowthStage,
  planting: { cropCategory: CropCategory; plantingMethod: PlantingMethod },
) {
  if (NOT_FOR_CATEGORY[planting.cropCategory].includes(stage)) return false;
  return !(stage === "sprouted" && planting.plantingMethod === "transplant");
}

export function stagesFor(planting: {
  cropCategory: CropCategory;
  plantingMethod: PlantingMethod;
}) {
  return GROWTH_STAGES.filter((stage) => stageApplies(stage, planting));
}

export function stageOrder(stage: GrowthStage) {
  return GROWTH_STAGES.indexOf(stage);
}

// The stages marked by hand that a plant must have gone through to reach this one and that it hasn't
// reached: those after the last stage it did reach, and before this one. Stages that don't apply to
// the planting are left out, so a transplant never gets sprouted. Marking a stage, or reaching
// first_harvest, marks these with it, so a plant never skips a stage.
export function stagesLeadingUpTo(
  planting: { cropCategory: CropCategory; plantingMethod: PlantingMethod },
  stage: GrowthStage,
  reached: readonly GrowthStage[],
) {
  const order = stageOrder(stage);
  const lastBefore = Math.max(-1, ...reached.map(stageOrder).filter((other) => other < order));
  return stagesFor(planting).filter(
    (s) => isManualStage(s) && stageOrder(s) > lastBefore && stageOrder(s) < order,
  );
}

// For messages: "true_leaves" is "True leaves".
export function stageName(stage: GrowthStage) {
  const words = stage.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const CATEGORY_NAMES: Record<CropCategory, string> = {
  leafy_green: "leafy greens",
  fruiting: "fruiting crops",
  root: "root crops",
};

export function categoryName(category: CropCategory) {
  return CATEGORY_NAMES[category];
}
