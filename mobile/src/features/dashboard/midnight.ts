// Construct the next calendar midnight rather than adding 24 hours: DST days can be 23 or
// 25 hours long. Recalculate on foregrounding in case the device's clock or zone changed.
export function millisecondsUntilMidnight(now = new Date()) {
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  return Math.max(1, midnight.getTime() - now.getTime());
}
