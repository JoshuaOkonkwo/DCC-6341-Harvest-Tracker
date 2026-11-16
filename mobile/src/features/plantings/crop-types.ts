import type { CropCategory, PlantingMethod } from "./types";

// The choices for a planting's crop type and how it was started, which decide its growth stages.
// The examples are the client's (docs/data-model.md, Planting).

export const CROP_CATEGORIES: { value: CropCategory; label: string; description: string }[] = [
  {
    value: "leafy_green",
    label: "Leafy greens",
    description: "Collards, kale, lettuce, spinach. Often picked again and again.",
  },
  {
    value: "fruiting",
    label: "Fruiting crops",
    description: "Tomatoes, cucumbers, peppers, squash. They flower and fruit.",
  },
  {
    value: "root",
    label: "Root crops",
    description: "Carrots, radishes, beets, turnips. Harvested once.",
  },
];

export const PLANTING_METHODS: { value: PlantingMethod; label: string; description: string }[] = [
  { value: "seed", label: "Seed", description: "Sown as a seed, so it will sprout." },
  {
    value: "transplant",
    label: "Transplant",
    description: "Planted as a seedling that was already growing.",
  },
];

export function cropCategoryLabel(category: CropCategory) {
  return CROP_CATEGORIES.find((c) => c.value === category)?.label ?? category;
}

export function plantingMethodLabel(method: PlantingMethod) {
  return PLANTING_METHODS.find((m) => m.value === method)?.label ?? method;
}
