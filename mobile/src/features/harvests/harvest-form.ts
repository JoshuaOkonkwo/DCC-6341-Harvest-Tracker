import { fromDateText, toDateText } from "@/lib/date-text";
import { formatPlantedOn } from "@/features/plantings/format";
import { plantedAtFrom, plantedOnFrom } from "@/features/plantings/planting-form";
import type { UnitGroup } from "@/features/plantings/units";

import type { Harvest } from "./types";

// The API's limits (see "Harvests" in docs/api.md).
export const MAX_QUANTITY_LENGTH = 20;
// The largest amount the API takes.
export const MAX_AMOUNT = 1_000_000;
export const MAX_UNIT_LENGTH = 50;
export const MAX_DESTINATION_LENGTH = 100;
export const MAX_NOTES_LENGTH = 2000;
export const MAX_PHOTOS = 10;

// The standard units for a yield, listed first in the unit picker. Anything else is typed there. Units are
// plain text (see docs/data-model.md, Units), so these are only suggestions.
export const HARVEST_UNIT_GROUPS: UnitGroup[] = [
  { label: "Weight", units: ["g", "kg", "oz", "lb"] },
  { label: "Count", units: ["items", "bunches", "heads"] },
];

// Where a harvest commonly goes, offered as one-tap fills. The destination is free text, so any
// other is typed.
export const SUGGESTED_DESTINATIONS = ["Cafeteria", "Taken home", "Donated", "Sold", "Composted"];

// What the form holds: everything as typed.
export type HarvestFields = {
  harvestedOn: string;
  yieldQuantity: string;
  yieldUnit: string;
  destination: string;
  notes: string;
};

// What the form hands on: trimmed, with empty optional fields left out.
export type HarvestValues = {
  harvestedAt: string;
  yieldQuantity: string;
  yieldUnit: string;
  destination: string | undefined;
  notes: string | undefined;
};

// What to send to change a harvest. null clears where it went and the notes.
export type HarvestChanges = {
  harvestedAt?: string;
  yieldQuantity?: string;
  yieldUnit?: string;
  destination?: string | null;
  notes?: string | null;
};

export type HarvestErrors = Partial<Record<keyof HarvestFields, string>>;

type Validated = { values: HarvestValues } | { errors: HarvestErrors };

// A new form starts on today, since most harvests are recorded the day they're picked.
export function emptyHarvest(now = new Date()): HarvestFields {
  return {
    harvestedOn: toDateText(now),
    yieldQuantity: "",
    yieldUnit: "",
    destination: "",
    notes: "",
  };
}

// Checks what the API requires, written as words that say how to fix each one, so mistakes are
// caught before anything is uploaded. Lengths are counted after trimming. A harvest is a calendar
// day that can't be after today or before the planting's day.
export function validateHarvest(
  input: HarvestFields,
  context: { plantedAt: string },
  now = new Date(),
): Validated {
  const harvestedOn = input.harvestedOn.trim();
  const yieldQuantity = input.yieldQuantity.trim();
  const yieldUnit = input.yieldUnit.trim();
  const destination = input.destination.trim();
  const notes = input.notes.trim();
  const plantedOn = plantedOnFrom(context.plantedAt);
  const errors: HarvestErrors = {};

  if (harvestedOn === "") errors.harvestedOn = "Enter the date it was harvested.";
  else if (!fromDateText(harvestedOn)) {
    errors.harvestedOn = "Enter a real date as YYYY-MM-DD, for example 2026-06-10.";
  } else if (harvestedOn > toDateText(now)) {
    errors.harvestedOn = "Choose a date that isn't in the future.";
  } else if (harvestedOn < plantedOn) {
    errors.harvestedOn = `Choose a date on or after the planting date, ${formatPlantedOn(context.plantedAt)}.`;
  }

  if (yieldQuantity === "") errors.yieldQuantity = "Enter how much was harvested.";
  else if (!/^\d+(\.\d+)?$/.test(yieldQuantity) || Number(yieldQuantity) <= 0) {
    errors.yieldQuantity = "Enter a number greater than 0, for example 3 or 2.5.";
  } else if (yieldQuantity.length > MAX_QUANTITY_LENGTH) {
    errors.yieldQuantity = `Use ${MAX_QUANTITY_LENGTH} characters or fewer for the amount.`;
  } else if (Number(yieldQuantity) > MAX_AMOUNT) {
    errors.yieldQuantity = `Enter an amount of ${MAX_AMOUNT.toLocaleString("en-US")} or less.`;
  }

  if (yieldUnit === "") errors.yieldUnit = "Choose a unit, such as lb or bunches.";
  else if (yieldUnit.length > MAX_UNIT_LENGTH) {
    errors.yieldUnit = `Use ${MAX_UNIT_LENGTH} characters or fewer for the unit.`;
  }

  if (destination.length > MAX_DESTINATION_LENGTH) {
    errors.destination = `Use ${MAX_DESTINATION_LENGTH} characters or fewer for where it went.`;
  }

  if (notes.length > MAX_NOTES_LENGTH) {
    errors.notes = `Use ${MAX_NOTES_LENGTH} characters or fewer for the notes.`;
  }

  if (Object.keys(errors).length > 0) return { errors };
  return {
    values: {
      // The same noon-UTC day a planting's date uses.
      harvestedAt: plantedAtFrom(harvestedOn),
      yieldQuantity,
      yieldUnit,
      destination: destination === "" ? undefined : destination,
      notes: notes === "" ? undefined : notes,
    },
  };
}

// The form filled in with a harvest as it is now, for editing it.
export function harvestFieldsFrom(harvest: Harvest): HarvestFields {
  return {
    harvestedOn: plantedOnFrom(harvest.harvestedAt),
    yieldQuantity: harvest.yieldQuantity,
    yieldUnit: harvest.yieldUnit,
    destination: harvest.destination ?? "",
    notes: harvest.notes ?? "",
  };
}

// What to send to change a harvest into what the form now holds: only the fields that differ. An
// optional field that was emptied becomes null, which clears it. Empty means nothing changed.
export function harvestChangesFrom(current: Harvest, next: HarvestValues) {
  const changes: HarvestChanges = {};
  if (plantedOnFrom(next.harvestedAt) !== plantedOnFrom(current.harvestedAt)) {
    changes.harvestedAt = next.harvestedAt;
  }
  if (Number(next.yieldQuantity) !== Number(current.yieldQuantity)) {
    changes.yieldQuantity = next.yieldQuantity;
  }
  if (next.yieldUnit !== current.yieldUnit) changes.yieldUnit = next.yieldUnit;
  if (next.destination !== (current.destination ?? undefined)) {
    changes.destination = next.destination ?? null;
  }
  if (next.notes !== (current.notes ?? undefined)) changes.notes = next.notes ?? null;
  return changes;
}

// Whether the person may change or delete this harvest, by the API's rule (see "Harvests" in
// docs/api.md): anyone with edit_planting, or whoever recorded it while they can still record
// harvests. The API refuses everyone else anyway.
export function canChangeHarvest(
  harvest: Pick<Harvest, "recordedByUserId">,
  capabilities: string[],
  userId: string | undefined,
) {
  if (capabilities.includes("edit_planting")) return true;
  return (
    userId !== undefined &&
    harvest.recordedByUserId === userId &&
    capabilities.includes("add_harvest")
  );
}
