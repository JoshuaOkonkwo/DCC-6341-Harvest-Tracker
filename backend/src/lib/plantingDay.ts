// Dates recorded against a planting, such as when an observation was made or a growth stage reached,
// follow the same rules: not in the future, and not before the planting's day.

// How far ahead of the server's clock a date may be, for a phone whose clock runs fast.
export const CLOCK_SKEW_MS = 5 * 60 * 1000;

// The earliest time zone is 14 hours ahead of UTC.
const EARLIEST_OFFSET_MS = 14 * 60 * 60 * 1000;

// A planting's date is a calendar day (the app stores it at noon UTC), so something recorded that
// morning can come before plantedAt. The earliest moment that is still the planting day somewhere is
// midnight at the start of that UTC day in the earliest time zone.
export function startOfPlantingDay(plantedAt: Date) {
  const midnightUtc = Date.UTC(
    plantedAt.getUTCFullYear(),
    plantedAt.getUTCMonth(),
    plantedAt.getUTCDate(),
  );
  return midnightUtc - EARLIEST_OFFSET_MS;
}

export function isInFuture(date: Date) {
  return date.getTime() > Date.now() + CLOCK_SKEW_MS;
}

// "2026-03-15", for messages.
export function dayOf(date: Date) {
  return date.toISOString().slice(0, 10);
}
