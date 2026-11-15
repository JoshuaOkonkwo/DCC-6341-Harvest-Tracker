// Which growth stages apply to a planting (see crop-types.ts and docs/data-model.md, Milestone).
export type CropCategory = "leafy_green" | "fruiting" | "root";
export type PlantingMethod = "seed" | "transplant";

// A crop or batch planted in a bed. Quantities are text because the server keeps them exact.
export type Planting = {
  id: string;
  gardenBedId: string;
  cropName: string;
  variety: string | null;
  cropCategory: CropCategory;
  plantingMethod: PlantingMethod;
  plantedAt: string;
  initialQuantity: string;
  initialQuantityUnit: string;
  notes: string | null;
  // The planting's cell in its bed's grid, counted from 1. A finished planting keeps its cell as
  // history, but no longer holds it: a new planting can take it.
  gridRow: number;
  gridColumn: number;
  status: "planned" | "active" | "completed";
  endedAt: string | null;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

// One planting on its own also says what the signed-in person may do on its garden.
export type PlantingDetail = Planting & { capabilities: string[] };

export type PlantingPhoto = {
  id: string;
  plantingId: string;
  caption: string | null;
  mediaType: string;
  uploadedByUserId: string;
  createdAt: string;
  // A link that expires. null if Storage can't find the file.
  url: string | null;
};
