import type { ClassroomChanges, NewClassroom } from "./api";
import type { CardColor } from "@/constants/card-colors";
import type { Classroom } from "./types";

// The API's limits (see docs/api.md, Classrooms).
export const MAX_NAME_LENGTH = 100;
export const MAX_SECTION_LENGTH = 50;
export const MAX_DESCRIPTION_LENGTH = 500;

export type ClassroomFields = {
  name: string;
  sectionLabel: string;
  description: string;
  color: CardColor;
};

type FieldErrors = { name?: string; sectionLabel?: string; description?: string };

// The same rules the API applies, as words that say how to fix each one. Lengths are counted after
// trimming. An empty section or description means none.
export function validateClassroom(
  input: ClassroomFields,
): { values: NewClassroom } | { errors: FieldErrors } {
  const name = input.name.trim();
  const sectionLabel = input.sectionLabel.trim();
  const description = input.description.trim();
  const errors: FieldErrors = {};

  if (name === "") errors.name = "Enter a name for the class.";
  else if (name.length > MAX_NAME_LENGTH) {
    errors.name = `Use ${MAX_NAME_LENGTH} characters or fewer for the name.`;
  }
  if (sectionLabel.length > MAX_SECTION_LENGTH) {
    errors.sectionLabel = `Use ${MAX_SECTION_LENGTH} characters or fewer for the section.`;
  }
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    errors.description = `Use ${MAX_DESCRIPTION_LENGTH} characters or fewer for the description.`;
  }
  if (Object.keys(errors).length > 0) return { errors };

  return {
    values: {
      name,
      color: input.color,
      ...(sectionLabel === "" ? {} : { sectionLabel }),
      ...(description === "" ? {} : { description }),
    },
  };
}

// What to send to change a class into what the form now holds: only the fields that differ. An
// emptied section or description becomes null, which clears it. Empty means nothing changed.
export function classroomChangesFrom(
  current: { name: string; sectionLabel: string | null; description: string | null; color: string },
  next: NewClassroom,
) {
  const changes: ClassroomChanges = {};
  if (next.name !== current.name) changes.name = next.name;
  if ((next.sectionLabel ?? null) !== current.sectionLabel) {
    changes.sectionLabel = next.sectionLabel ?? null;
  }
  if ((next.description ?? null) !== current.description) {
    changes.description = next.description ?? null;
  }
  if (next.color !== current.color) changes.color = next.color;
  return changes;
}

// "Biology (Period 2)", or just the name, as a planting is "Tomato (Roma)".
export function classTitle(classroom: { name: string; sectionLabel: string | null }) {
  return classroom.sectionLabel ? `${classroom.name} (${classroom.sectionLabel})` : classroom.name;
}

export function studentsLabel(count: number) {
  return count === 1 ? "1 student" : `${count} students`;
}

export function fullName(person: { firstName: string; lastName: string }) {
  return `${person.firstName} ${person.lastName}`.trim();
}

// The line under a class's name: its section, and how many students it has for those who may see
// that. "Period 2, 24 students".
export function classroomContext(classroom: Classroom) {
  return [
    classroom.sectionLabel,
    classroom.actions.includes("view_students") ? studentsLabel(classroom.studentCount) : null,
  ]
    .filter(Boolean)
    .join(", ");
}
