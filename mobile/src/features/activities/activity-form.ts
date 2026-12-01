import { fromDateAndTimeText, toDateText, toTimeText } from "@/lib/date-text";

import type { ActivityChanges, LinkValue, RequirementValues } from "./api";
import type {
  Activity,
  ActivityLink,
  ActivityStatus,
  ParticipationStatus,
  Requirement,
  RequirementType,
} from "./types";

// The API's limits (see docs/api.md, Classroom activities).
export const MAX_TITLE_LENGTH = 100;
export const MAX_INSTRUCTIONS_LENGTH = 4000;
export const MAX_REQUIREMENTS = 10;
export const MAX_MINIMUM_COUNT = 50;
export const MAX_METRIC_LENGTH = 100;
export const MAX_UNIT_LENGTH = 50;
export const MAX_REQUIREMENT_INSTRUCTIONS_LENGTH = 500;

// A new activity is due a week from today, at the end of the day.
const DEFAULT_DUE_DAYS = 7;
const DEFAULT_DUE_TIME = "23:59";

// One requirement as typed. key tells rows apart while they are added and removed. The minimum is
// text so a half-typed number can be shown.
export type RequirementFields = {
  key: string;
  requirementType: RequirementType;
  metricName: string;
  expectedUnit: string;
  minimumCount: string;
  instructions: string;
};

// The garden, and optionally the bed and planting in it, that the activity is about. Each narrower
// choice needs the one above it.
export type LinkFields = { gardenId?: string; gardenBedId?: string; plantingId?: string };

export type ActivityFields = {
  title: string;
  instructions: string;
  dueOn: string;
  dueTime: string;
  link: LinkFields;
  requirements: RequirementFields[];
};

export type ActivityValues = {
  title: string;
  instructions: string;
  dueAt: string;
  link: LinkValue;
  requirements: RequirementValues[];
};

export type RequirementErrors = Partial<
  Record<"metricName" | "expectedUnit" | "minimumCount" | "instructions", string>
>;

export type ActivityErrors = {
  title?: string;
  instructions?: string;
  dueOn?: string;
  dueTime?: string;
  // By row key.
  requirements?: Record<string, RequirementErrors>;
  // About the requirements as a whole, such as there being none to publish.
  requirementList?: string;
};

// Saving keeps it as it is (a new activity becomes a draft). Publishing also needs a requirement.
export type SaveIntent = "save" | "publish";

export const REQUIREMENT_TYPES: { value: RequirementType; label: string; description: string }[] = [
  {
    value: "observation",
    label: "Observations",
    description: "Observations recorded on the planting, with notes, measurements, or photos.",
  },
  {
    value: "measurement",
    label: "Measurements",
    description: "Measurements of one thing, such as height, across the observations.",
  },
  {
    value: "photo",
    label: "Photos",
    description: "Photos of the plant, on the observations or attached to the work.",
  },
];

export function emptyActivity(now = new Date()): ActivityFields {
  const due = new Date(now);
  due.setDate(due.getDate() + DEFAULT_DUE_DAYS);
  return {
    title: "",
    instructions: "",
    dueOn: toDateText(due),
    dueTime: DEFAULT_DUE_TIME,
    link: {},
    requirements: [],
  };
}

export function emptyRequirement(key: string, requirementType: RequirementType): RequirementFields {
  return {
    key,
    requirementType,
    metricName: "",
    expectedUnit: "",
    minimumCount: "1",
    instructions: "",
  };
}

function linkFieldsOf(link: ActivityLink | null): LinkFields {
  if (!link) return {};
  return {
    gardenId: link.gardenId,
    ...(link.gardenBedId ? { gardenBedId: link.gardenBedId } : {}),
    ...(link.plantingId ? { plantingId: link.plantingId } : {}),
  };
}

// The form filled in with an activity, for editing it. The due date is shown in local time.
export function fieldsFromActivity(activity: Activity): ActivityFields {
  const due = new Date(activity.dueAt);
  return {
    title: activity.title,
    instructions: activity.instructions,
    dueOn: toDateText(due),
    dueTime: toTimeText(due),
    link: linkFieldsOf(activity.link),
    requirements: activity.requirements.map((requirement, index) => ({
      key: `r${index}`,
      requirementType: requirement.requirementType,
      metricName: requirement.metricName ?? "",
      expectedUnit: requirement.expectedUnit ?? "",
      minimumCount: String(requirement.minimumCount),
      instructions: requirement.instructions ?? "",
    })),
  };
}

// The narrowest choice made: a planting, else a bed, else a garden, else none.
export function linkValueOf(link: LinkFields): LinkValue {
  if (link.plantingId) return { kind: "planting", id: link.plantingId };
  if (link.gardenBedId) return { kind: "bed", id: link.gardenBedId };
  if (link.gardenId) return { kind: "garden", id: link.gardenId };
  return null;
}

const A_REQUIREMENT: Record<Exclude<RequirementType, "measurement">, string> = {
  observation: "an observation requirement",
  photo: "a photo requirement",
};

function checkRequirement(row: RequirementFields): RequirementErrors {
  const errors: RequirementErrors = {};
  const minimum = row.minimumCount.trim();
  if (!/^\d+$/.test(minimum) || Number(minimum) < 1) {
    errors.minimumCount = "Enter a whole number of at least 1.";
  } else if (Number(minimum) > MAX_MINIMUM_COUNT) {
    errors.minimumCount = `Ask for ${MAX_MINIMUM_COUNT} or fewer.`;
  }
  if (row.requirementType === "measurement") {
    const metricName = row.metricName.trim();
    if (metricName === "") errors.metricName = "Enter what to measure, such as height.";
    else if (metricName.length > MAX_METRIC_LENGTH) {
      errors.metricName = `Use ${MAX_METRIC_LENGTH} characters or fewer.`;
    }
    if (row.expectedUnit.trim().length > MAX_UNIT_LENGTH) {
      errors.expectedUnit = `Use ${MAX_UNIT_LENGTH} characters or fewer for the unit.`;
    }
  }
  if (row.instructions.trim().length > MAX_REQUIREMENT_INSTRUCTIONS_LENGTH) {
    errors.instructions = `Use ${MAX_REQUIREMENT_INSTRUCTIONS_LENGTH} characters or fewer.`;
  }
  return errors;
}

// A key that is the same for two requirements a student would meet the same way.
function duplicateKey(row: RequirementFields) {
  return row.requirementType === "measurement"
    ? `measurement:${row.metricName.trim().toLocaleLowerCase()}`
    : row.requirementType;
}

function requirementValuesOf(row: RequirementFields): RequirementValues {
  const instructions = row.instructions.trim();
  const values: RequirementValues = {
    requirementType: row.requirementType,
    minimumCount: Number(row.minimumCount.trim()),
  };
  if (row.requirementType === "measurement") {
    values.metricName = row.metricName.trim();
    const unit = row.expectedUnit.trim();
    if (unit !== "") values.expectedUnit = unit;
  }
  if (instructions !== "") values.instructions = instructions;
  return values;
}

// The same rules the API applies, as words that say how to fix each one. A due date must be to
// come, unless it's the one the activity already had (dueAtBefore), which is kept as it is.
export function validateActivity(
  input: ActivityFields,
  context: { intent: SaveIntent; now?: Date; dueAtBefore?: string },
): { values: ActivityValues } | { errors: ActivityErrors } {
  const now = context.now ?? new Date();
  const title = input.title.trim();
  const instructions = input.instructions.trim();
  const errors: ActivityErrors = {};

  if (title === "") errors.title = "Enter a title for the activity.";
  else if (title.length > MAX_TITLE_LENGTH) {
    errors.title = `Use ${MAX_TITLE_LENGTH} characters or fewer for the title.`;
  }
  if (instructions === "") errors.instructions = "Say what students should do.";
  else if (instructions.length > MAX_INSTRUCTIONS_LENGTH) {
    errors.instructions = `Use ${MAX_INSTRUCTIONS_LENGTH} characters or fewer for the instructions.`;
  }

  const dueOn = input.dueOn.trim();
  const due = fromDateAndTimeText(dueOn, input.dueTime);
  if (dueOn === "") errors.dueOn = "Enter the due date.";
  else if (!fromDateAndTimeText(dueOn, "00:00")) {
    errors.dueOn = "Enter a real date as YYYY-MM-DD, for example 2026-12-04.";
  }
  if (input.dueTime.trim() === "") errors.dueTime = "Enter the time it's due.";
  else if (!fromDateAndTimeText("2000-01-01", input.dueTime)) {
    errors.dueTime = "Enter a time as HH:MM, for example 09:30 or 15:00.";
  }
  const unchanged =
    due !== undefined &&
    context.dueAtBefore !== undefined &&
    toMinute(due.toISOString()) === toMinute(context.dueAtBefore);
  if (due && !unchanged && due.getTime() <= now.getTime() && !errors.dueOn) {
    errors.dueOn = "Choose a due date and time that haven't passed.";
  }

  const rowErrors: Record<string, RequirementErrors> = {};
  const seen = new Set<string>();
  for (const row of input.requirements) {
    const found = checkRequirement(row);
    const key = duplicateKey(row);
    if (seen.has(key)) {
      if (row.requirementType !== "measurement") {
        errors.requirementList = `There's already ${A_REQUIREMENT[row.requirementType]}. Remove one of them.`;
      } else if (!found.metricName) {
        found.metricName = "This measurement is already required. Remove one of them.";
      }
    }
    seen.add(key);
    if (Object.keys(found).length > 0) rowErrors[row.key] = found;
  }
  if (Object.keys(rowErrors).length > 0) errors.requirements = rowErrors;
  if (input.requirements.length > MAX_REQUIREMENTS) {
    errors.requirementList = `Use ${MAX_REQUIREMENTS} requirements or fewer.`;
  } else if (context.intent === "publish" && input.requirements.length === 0) {
    errors.requirementList = "Add at least one requirement before publishing.";
  }

  if (Object.keys(errors).length > 0 || !due) return { errors };
  return {
    values: {
      title,
      instructions,
      dueAt: due.toISOString(),
      link: linkValueOf(input.link),
      requirements: input.requirements.map(requirementValuesOf),
    },
  };
}

function toMinute(time: string) {
  return Math.floor(new Date(time).getTime() / 60_000);
}

function currentLink(activity: Activity): LinkValue {
  return linkValueOf(linkFieldsOf(activity.link));
}

function sameLink(a: LinkValue, b: LinkValue) {
  return a?.kind === b?.kind && a?.id === b?.id;
}

function sameRequirements(current: Requirement[], next: RequirementValues[]) {
  return (
    current.length === next.length &&
    current.every((requirement, index) => {
      const other = next[index];
      return (
        other !== undefined &&
        requirement.requirementType === other.requirementType &&
        (requirement.metricName ?? undefined) === other.metricName &&
        (requirement.expectedUnit ?? undefined) === other.expectedUnit &&
        requirement.minimumCount === other.minimumCount &&
        (requirement.instructions ?? undefined) === other.instructions
      );
    })
  );
}

// What to send to change an activity into what the form now holds: only what differs. Empty means
// nothing changed.
export function activityChangesFrom(current: Activity, next: ActivityValues): ActivityChanges {
  const changes: ActivityChanges = {};
  if (next.title !== current.title) changes.title = next.title;
  if (next.instructions !== current.instructions) changes.instructions = next.instructions;
  // The form shows the due date to the minute, so seconds it can't show don't count as a change.
  if (toMinute(next.dueAt) !== toMinute(current.dueAt)) changes.dueAt = next.dueAt;
  if (!sameLink(next.link, currentLink(current))) changes.link = next.link;
  if (!sameRequirements(current.requirements, next.requirements)) {
    changes.requirements = next.requirements;
  }
  return changes;
}

// "3 measurements of height, in cm", "1 observation", "2 photos".
export function requirementLabel(requirement: {
  requirementType: RequirementType;
  metricName: string | null;
  expectedUnit: string | null;
  minimumCount: number;
}) {
  const count = requirement.minimumCount;
  const plural = count === 1 ? "" : "s";
  if (requirement.requirementType === "measurement") {
    const unit = requirement.expectedUnit ? ` in ${requirement.expectedUnit}` : "";
    return `${count} measurement${plural} of ${requirement.metricName ?? ""}${unit}`;
  }
  return `${count} ${requirement.requirementType}${plural}`;
}

// "Due Fri, Dec 4, 3:00 PM", in the person's own time zone. It reads the same once it's past; a
// "Past due" badge beside the title says so, the way Canvas marks late work.
export function dueLabel(dueAt: string) {
  const text = new Date(dueAt).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return `Due ${text}`;
}

export function isPastDue(dueAt: string, now = new Date()) {
  return new Date(dueAt).getTime() < now.getTime();
}

export const STATUS_LABELS: Record<ActivityStatus, string> = {
  draft: "Draft",
  published: "Open",
  closed: "Closed",
  archived: "Archived",
};

// The line under an activity's due date on its own page, saying in words where it stands.
export function statusNote(status: ActivityStatus, pastDue: boolean) {
  switch (status) {
    case "draft":
      return "Draft. Students can't see it yet.";
    case "published":
      return pastDue ? "Late work is still accepted." : "Open for submissions.";
    case "closed":
      return "Closed. Submissions are no longer accepted.";
    case "archived":
      return "Archived. Students can't see it.";
  }
}

export const PARTICIPATION_LABELS: Record<ParticipationStatus, string> = {
  submitted: "Submitted",
  late: "Late",
  missing: "Missing",
  pending: "Not yet submitted",
};

// "Bed A, School garden", "Tomato (Roma), Bed A, School garden", or the garden alone.
export function linkLabel(link: ActivityLink) {
  const crop = link.cropName
    ? link.variety
      ? `${link.cropName} (${link.variety})`
      : link.cropName
    : undefined;
  return [crop, link.bedName, link.gardenName].filter(Boolean).join(", ");
}
