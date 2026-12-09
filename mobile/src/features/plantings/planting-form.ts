import { fromDateText, toDateText } from "@/lib/date-text";

import type { CropCategory, Planting, PlantingMethod } from "./types";

// The API's limits (see docs/api.md, Plantings).
export const MAX_CROP_LENGTH = 100;
export const MAX_VARIETY_LENGTH = 100;
export const MAX_QUANTITY_LENGTH = 20;
// The largest amount the API takes.
export const MAX_AMOUNT = 1_000_000;
export const MAX_UNIT_LENGTH = 50;
export const MAX_NOTES_LENGTH = 2000;

// What the form holds: everything as typed.
export type PlantingFields = {
  cropName: string;
  variety: string;
  // Chosen from a few options, so nothing until one is picked.
  cropCategory: CropCategory | undefined;
  plantingMethod: PlantingMethod | undefined;
  plantedOn: string;
  initialQuantity: string;
  initialQuantityUnit: string;
  notes: string;
};

// What a form hands on: trimmed, with empty optional fields left out.
export type PlantingValues = {
  cropName: string;
  variety: string | undefined;
  cropCategory: CropCategory;
  plantingMethod: PlantingMethod;
  plantedAt: string;
  initialQuantity: string;
  initialQuantityUnit: string;
  notes: string | undefined;
};

export type PlantingChanges = {
  cropName?: string;
  variety?: string | null;
  cropCategory?: CropCategory;
  plantingMethod?: PlantingMethod;
  plantedAt?: string;
  initialQuantity?: string;
  initialQuantityUnit?: string;
  notes?: string | null;
};

export type PlantingFieldErrors = Partial<Record<keyof PlantingFields, string>>;

type Validated = { values: PlantingValues } | { errors: PlantingFieldErrors };

// The day is what matters. Noon UTC keeps it the same day in nearly every time zone.
export function plantedAtFrom(plantedOn: string) {
  return `${plantedOn}T12:00:00.000Z`;
}

export function plantedOnFrom(plantedAt: string) {
  return plantedAt.slice(0, 10);
}

// Checks what the database requires (see docs/data-model.md), written as words that say how to fix
// each one. Lengths are counted after trimming. A planting records what was planted, so its date
// can't be after today.
export function validatePlanting(input: PlantingFields, now = new Date()): Validated {
  const cropName = input.cropName.trim();
  const variety = input.variety.trim();
  const plantedOn = input.plantedOn.trim();
  const initialQuantity = input.initialQuantity.trim();
  const initialQuantityUnit = input.initialQuantityUnit.trim();
  const notes = input.notes.trim();
  const errors: PlantingFieldErrors = {};

  if (cropName === "") errors.cropName = "Enter the crop.";
  else if (cropName.length > MAX_CROP_LENGTH) {
    errors.cropName = `Use ${MAX_CROP_LENGTH} characters or fewer for the crop.`;
  }

  if (variety.length > MAX_VARIETY_LENGTH) {
    errors.variety = `Use ${MAX_VARIETY_LENGTH} characters or fewer for the variety.`;
  }

  if (!input.cropCategory) errors.cropCategory = "Choose the crop type.";
  if (!input.plantingMethod)
    errors.plantingMethod = "Choose whether it started as a seed or a transplant.";

  if (plantedOn === "") errors.plantedOn = "Enter the date it was planted.";
  else if (!fromDateText(plantedOn)) {
    errors.plantedOn = "Enter a real date as YYYY-MM-DD, for example 2026-03-15.";
  } else if (plantedOn > toDateText(now)) {
    errors.plantedOn = "Choose a date that isn't in the future.";
  }

  if (initialQuantity === "") errors.initialQuantity = "Enter how much was planted.";
  else if (!/^\d+(\.\d+)?$/.test(initialQuantity) || Number(initialQuantity) <= 0) {
    errors.initialQuantity = "Enter a number greater than 0, for example 6 or 2.5.";
  } else if (initialQuantity.length > MAX_QUANTITY_LENGTH) {
    errors.initialQuantity = `Use ${MAX_QUANTITY_LENGTH} characters or fewer for the quantity.`;
  } else if (Number(initialQuantity) > MAX_AMOUNT) {
    errors.initialQuantity = `Enter a quantity of ${MAX_AMOUNT.toLocaleString("en-US")} or less.`;
  }

  if (initialQuantityUnit === "")
    errors.initialQuantityUnit = "Choose a unit, such as seeds or plants.";
  else if (initialQuantityUnit.length > MAX_UNIT_LENGTH) {
    errors.initialQuantityUnit = `Use ${MAX_UNIT_LENGTH} characters or fewer for the unit.`;
  }

  if (notes.length > MAX_NOTES_LENGTH) {
    errors.notes = `Use ${MAX_NOTES_LENGTH} characters or fewer for the notes.`;
  }

  if (Object.keys(errors).length > 0 || !input.cropCategory || !input.plantingMethod) {
    return { errors };
  }
  return {
    values: {
      cropName,
      variety: variety === "" ? undefined : variety,
      cropCategory: input.cropCategory,
      plantingMethod: input.plantingMethod,
      plantedAt: plantedAtFrom(plantedOn),
      initialQuantity,
      initialQuantityUnit,
      notes: notes === "" ? undefined : notes,
    },
  };
}

// What to send to change a planting into what the form now holds: only the fields that differ. An
// optional field that was emptied becomes null, which clears it. Empty means nothing changed.
export function plantingChangesFrom(
  current: Pick<
    Planting,
    | "cropName"
    | "variety"
    | "cropCategory"
    | "plantingMethod"
    | "plantedAt"
    | "initialQuantity"
    | "initialQuantityUnit"
    | "notes"
  >,
  next: PlantingValues,
) {
  const changes: PlantingChanges = {};
  if (next.cropName !== current.cropName) changes.cropName = next.cropName;
  if (next.variety !== (current.variety ?? undefined)) changes.variety = next.variety ?? null;
  if (next.cropCategory !== current.cropCategory) changes.cropCategory = next.cropCategory;
  if (next.plantingMethod !== current.plantingMethod) changes.plantingMethod = next.plantingMethod;
  if (plantedOnFrom(next.plantedAt) !== plantedOnFrom(current.plantedAt)) {
    changes.plantedAt = next.plantedAt;
  }
  if (Number(next.initialQuantity) !== Number(current.initialQuantity)) {
    changes.initialQuantity = next.initialQuantity;
  }
  if (next.initialQuantityUnit !== current.initialQuantityUnit) {
    changes.initialQuantityUnit = next.initialQuantityUnit;
  }
  if (next.notes !== (current.notes ?? undefined)) changes.notes = next.notes ?? null;
  return changes;
}
