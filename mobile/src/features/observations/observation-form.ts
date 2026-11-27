import { fromDateAndTimeText, toDateText, toTimeText } from "@/lib/date-text";
import { formatPlantedOn } from "@/features/plantings/format";
import { plantedOnFrom } from "@/features/plantings/planting-form";
import type { UnitGroup } from "@/features/plantings/units";

import type { GrowthObservation } from "./types";

// The API's limits (see "Growth observations" in docs/api.md).
export const MAX_NOTES_LENGTH = 2000;
export const MAX_MEASUREMENTS = 20;
export const MAX_PHOTOS = 10;
export const MAX_METRIC_LENGTH = 100;
export const MAX_VALUE_LENGTH = 20;
export const MAX_UNIT_LENGTH = 50;

// A count must be a whole number; other units can have decimals.
const COUNT_UNIT = "count";

// Common measurements, offered as one-tap rows. Anything else is typed into a row from "Other…". Metric
// names and units are plain text (see docs/data-model.md, Units), so these are only suggestions.
// A size is measured in a length unit; a count always in "count". The order is the order the
// backend lists measurements in (growthObservationRepository.ts), so keep the two in step.
export type SuggestedMetric = { metricName: string; unit: string; kind: "size" | "count" };

export const SUGGESTED_METRICS: SuggestedMetric[] = [
  { metricName: "height", unit: "cm", kind: "size" },
  { metricName: "width", unit: "cm", kind: "size" },
  { metricName: "stem width", unit: "mm", kind: "size" },
  { metricName: "leaf count", unit: COUNT_UNIT, kind: "count" },
  { metricName: "flower count", unit: COUNT_UNIT, kind: "count" },
  { metricName: "fruit count", unit: COUNT_UNIT, kind: "count" },
];

// The suggestion a metric name is, if any, ignoring case and surrounding spaces.
export function suggestionFor(metricName: string) {
  return SUGGESTED_METRICS.find((s) => sameMetric(s.metricName, metricName));
}

// The standard units for a measurement, listed first in the unit picker. Anything else is typed
// there.
export const LENGTH_UNIT_GROUP: UnitGroup = {
  label: "Length",
  units: ["mm", "cm", "m", "in", "ft"],
};

export const OBSERVATION_UNIT_GROUPS: UnitGroup[] = [
  LENGTH_UNIT_GROUP,
  { label: "Count", units: [COUNT_UNIT] },
];

// One measurement row as typed. key tells rows apart while they are added and removed.
export type MeasurementFields = { key: string; metricName: string; value: string; unit: string };

// What the form holds: everything as typed.
export type ObservationFields = {
  observedOn: string;
  observedTime: string;
  notes: string;
  measurements: MeasurementFields[];
};

export type MeasurementValues = { metricName: string; value: string; unit: string };

// What the form hands on: trimmed, with rows left entirely blank dropped.
export type ObservationValues = {
  observedAt: string;
  notes: string | undefined;
  measurements: MeasurementValues[];
};

export type MeasurementErrors = Partial<Record<"metricName" | "value" | "unit", string>>;

export type ObservationErrors = {
  observedOn?: string;
  observedTime?: string;
  notes?: string;
  // By row key.
  measurements?: Record<string, MeasurementErrors>;
  // About the observation as a whole, such as having nothing in it.
  form?: string;
};

type Validated = { values: ObservationValues } | { errors: ObservationErrors };

// A new observation starts at the moment the form opens.
export function emptyObservation(now = new Date()): ObservationFields {
  return {
    observedOn: toDateText(now),
    observedTime: toTimeText(now),
    notes: "",
    measurements: [],
  };
}

export function sameMetric(a: string, b: string) {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
}

function isBlank(row: MeasurementFields) {
  return row.metricName.trim() === "" && row.value.trim() === "" && row.unit.trim() === "";
}

function checkMeasurement(row: MeasurementFields): MeasurementErrors {
  const metricName = row.metricName.trim();
  const value = row.value.trim();
  const unit = row.unit.trim();
  const errors: MeasurementErrors = {};

  if (metricName === "") errors.metricName = "Enter what was measured, such as height.";
  else if (metricName.length > MAX_METRIC_LENGTH) {
    errors.metricName = `Use ${MAX_METRIC_LENGTH} characters or fewer for the measurement.`;
  }

  if (value === "") errors.value = "Enter the value.";
  else if (!/^\d+(\.\d+)?$/.test(value)) {
    errors.value = "Enter a number of 0 or more, for example 18 or 4.5.";
  } else if (value.length > MAX_VALUE_LENGTH) {
    errors.value = `Use ${MAX_VALUE_LENGTH} characters or fewer for the value.`;
  } else if (sameMetric(unit, COUNT_UNIT) && !/^\d+$/.test(value)) {
    errors.value = "A count is a whole number, for example 11.";
  }

  if (unit === "") errors.unit = "Enter the unit, such as cm or count.";
  else if (unit.length > MAX_UNIT_LENGTH) {
    errors.unit = `Use ${MAX_UNIT_LENGTH} characters or fewer for the unit.`;
  }

  return errors;
}

// Whether the planting is dated after today (saved before future dates were refused), so it can't have observations
// yet: anything before its day is too early, and anything from its day on is in the future.
export function plantingIsAhead(plantedAt: string, now = new Date()) {
  return plantedOnFrom(plantedAt) > toDateText(now);
}

export function plantingAheadMessage(plantedAt: string) {
  return `This planting is dated ${formatPlantedOn(plantedAt)}, which hasn't come yet. Observations can be added from that day, or change the planting's date.`;
}

// Checks what the API requires, written as words that say how to fix each one, so most mistakes are
// caught before anything is uploaded. The planting's day comes from plantedAt; an observation on
// that day or later is fine. A row left entirely blank is ignored rather than refused.
export function validateObservation(
  input: ObservationFields,
  context: { plantedAt: string; photoCount: number; now?: Date },
): Validated {
  const now = context.now ?? new Date();
  const notes = input.notes.trim();
  const errors: ObservationErrors = {};

  const observedOn = input.observedOn.trim();
  const observedAt = fromDateAndTimeText(observedOn, input.observedTime);
  if (plantingIsAhead(context.plantedAt, now)) {
    // No date can pass, so say why instead of refusing each one in turn.
    errors.observedOn = plantingAheadMessage(context.plantedAt);
  } else if (observedOn === "") errors.observedOn = "Enter the date of the observation.";
  else if (!fromDateAndTimeText(observedOn, "00:00")) {
    errors.observedOn = "Enter a real date as YYYY-MM-DD, for example 2026-04-14.";
  } else if (observedOn > toDateText(now)) {
    errors.observedOn = "Choose a date that isn't in the future.";
  } else if (observedOn < plantedOnFrom(context.plantedAt)) {
    errors.observedOn = `Choose a date on or after the planting date, ${formatPlantedOn(context.plantedAt)}.`;
  }
  if (input.observedTime.trim() === "") errors.observedTime = "Enter the time.";
  else if (!fromDateAndTimeText("2000-01-01", input.observedTime)) {
    errors.observedTime = "Enter a time as HH:MM, for example 09:30 or 14:05.";
  }
  // The API allows a few minutes ahead, for phones whose clocks run fast. The form allows none.
  if (observedAt && !errors.observedOn && observedAt.getTime() > now.getTime()) {
    errors.observedTime = "Choose a time that isn't in the future.";
  }

  if (notes.length > MAX_NOTES_LENGTH) {
    errors.notes = `Use ${MAX_NOTES_LENGTH} characters or fewer for the notes.`;
  }

  const rows = input.measurements.filter((row) => !isBlank(row));
  const rowErrors: Record<string, MeasurementErrors> = {};
  rows.forEach((row, index) => {
    const found = checkMeasurement(row);
    const repeated = rows
      .slice(0, index)
      .some(
        (earlier) => row.metricName.trim() !== "" && sameMetric(earlier.metricName, row.metricName),
      );
    if (repeated && !found.metricName) {
      found.metricName = "This measurement is already in the list. Remove one of them.";
    }
    if (Object.keys(found).length > 0) rowErrors[row.key] = found;
  });
  if (Object.keys(rowErrors).length > 0) errors.measurements = rowErrors;
  if (rows.length > MAX_MEASUREMENTS) {
    errors.form = `Use ${MAX_MEASUREMENTS} measurements or fewer.`;
  } else if (notes === "" && rows.length === 0 && context.photoCount === 0) {
    errors.form = "Add notes, a measurement, or a photo.";
  }

  if (Object.keys(errors).length > 0 || !observedAt) return { errors };
  return {
    values: {
      observedAt: observedAt.toISOString(),
      notes: notes === "" ? undefined : notes,
      measurements: rows.map((row) => ({
        metricName: row.metricName.trim(),
        value: row.value.trim(),
        unit: row.unit.trim(),
      })),
    },
  };
}

// What to send to change an observation (see "Growth observations" in docs/api.md): only what
// differs. null clears the notes; measurements replaces them all.
export type ObservationChanges = {
  observedAt?: string;
  notes?: string | null;
  measurements?: MeasurementValues[];
};

// The form filled in with an observation as it is now, for editing it. Its time is shown to the
// minute, in the person's time zone, as when it was recorded.
export function observationFieldsFrom(observation: GrowthObservation): ObservationFields {
  const observedAt = new Date(observation.observedAt);
  return {
    observedOn: toDateText(observedAt),
    observedTime: toTimeText(observedAt),
    notes: observation.notes ?? "",
    measurements: observation.measurements.map((m, index) => ({
      key: `m${index + 1}`,
      metricName: m.metricName,
      value: m.value,
      unit: m.unit,
    })),
  };
}

function measurementKey(m: MeasurementValues) {
  return JSON.stringify([m.metricName.trim().toLocaleLowerCase(), m.value, m.unit]);
}

// What to send to change an observation into what the form now holds. The time counts as changed
// only if its minute did, since the form shows no seconds. The measurements are sent whole when any
// differs, ignoring their order. Empty means nothing changed.
export function observationChangesFrom(current: GrowthObservation, next: ObservationValues) {
  const changes: ObservationChanges = {};
  const was = new Date(current.observedAt);
  const now = new Date(next.observedAt);
  if (toDateText(was) !== toDateText(now) || toTimeText(was) !== toTimeText(now)) {
    changes.observedAt = next.observedAt;
  }
  if (next.notes !== (current.notes ?? undefined)) changes.notes = next.notes ?? null;
  const before = JSON.stringify(current.measurements.map(measurementKey).sort());
  const after = JSON.stringify(next.measurements.map(measurementKey).sort());
  if (before !== after) changes.measurements = next.measurements;
  return changes;
}

// Whether the person may change or delete this observation, by the API's rule: anyone with
// edit_planting, or whoever recorded it while they can still add observations. The API refuses
// everyone else anyway.
export function canChangeObservation(
  observation: Pick<GrowthObservation, "recordedByUserId">,
  capabilities: string[],
  userId: string | undefined,
) {
  if (capabilities.includes("edit_planting")) return true;
  return (
    userId !== undefined &&
    observation.recordedByUserId === userId &&
    capabilities.includes("add_observation")
  );
}
