export function dayText(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function periodFor(days: number, now = new Date()) {
  const start = new Date(now);
  start.setDate(start.getDate() - days + 1);
  return { from: dayText(start), to: dayText(now) };
}
export function rangeError(from: string, to: string, now = new Date()) {
  const valid = (value: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
  if (!valid(from) || !valid(to)) return "Use valid dates in YYYY-MM-DD format.";
  const days = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
  if (days < 1 || days > 366) return "Choose a range from 1 to 366 days.";
  return to > dayText(now) ? "End date cannot be in the future." : null;
}
