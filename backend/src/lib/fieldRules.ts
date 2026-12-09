import { z } from "zod";
import { MAX_GRID_SIZE } from "./gardenGrid.js";
import { LIMIT_MESSAGES, LIMITS } from "./limits.js";

// How names and descriptions of gardens and garden beds are written; a planting's crop name follows
// the same name rule. Organizations allow the same description but a shorter name (see
// routes/organizations.ts).
export const nameField = z.string().trim().min(1).max(100);
export const descriptionField = z.string().trim().max(500);

// How many rows or columns a garden's grid has.
export const gridSizeField = z.int().min(1).max(MAX_GRID_SIZE);

// A row or column of the grid, counted from 1. Whether it fits the garden's grid is checked against
// the garden, not here.
export const gridPositionField = z.int().min(1);

// The earliest time zone (UTC+14) is the first to reach each new day.
const EARLIEST_OFFSET_MS = 14 * 60 * 60 * 1000;

// Today somewhere on Earth, as "YYYY-MM-DD": the day in the earliest time zone.
function latestToday() {
  return new Date(Date.now() + EARLIEST_OFFSET_MS).toISOString().slice(0, 10);
}

// Zod runs this check even when the text failed the date-time check, so text that isn't a date is
// left to that check's error.
function notAfterToday(value: string) {
  const time = Date.parse(value);
  return Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) <= latestToday();
}

// A calendar day that has already come, such as a planting's or a harvest's date, sent as a
// date-time with a time zone, such as "2026-03-15T12:00:00.000Z". The day is what matters (the app
// sends noon UTC). Today is counted in the earliest time zone, so nobody's today is refused.
export const pastDayField = z.iso
  .datetime({ offset: true })
  .refine(notAfterToday, "Can't be in the future");

// An amount greater than 0, such as a planting's quantity or a harvest's yield. Kept as text so it
// is stored exactly, such as "6" or "2.5".
export const positiveAmountField = z
  .string()
  .trim()
  .max(20)
  .regex(/^\d+(\.\d+)?$/, "Must be a number such as 6 or 2.5")
  .refine((value) => Number(value) > 0, "Must be greater than 0")
  .refine((value) => Number(value) <= LIMITS.amount, LIMIT_MESSAGES.amount);

// A unit for an amount. Any unit is allowed (see "Units" in docs/data-model.md).
export const unitField = z.string().trim().min(1).max(50);

// A class's card colour. The app keeps the same list (mobile/src/features/classrooms/colors.ts).
export const CLASSROOM_COLORS = [
  "green",
  "teal",
  "blue",
  "indigo",
  "plum",
  "rose",
  "amber",
  "slate",
] as const;
export const classroomColorField = z.enum(CLASSROOM_COLORS);
// A garden's colour, from the same set as a class's.
export const gardenColorField = z.enum(CLASSROOM_COLORS);
// An organization's accent colour, from the same set.
export const organizationColorField = z.enum(CLASSROOM_COLORS);

// A class's section, such as "Period 2".
export const sectionLabelField = z.string().trim().min(1).max(50);
