// A day written as text, "YYYY-MM-DD", from the date's local calendar day (not UTC), so a date
// picked late in the evening isn't shifted to the next day.
export function toDateText(date: Date) {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// The local day a "YYYY-MM-DD" text names, or undefined if it isn't one. A day that doesn't exist,
// such as 2026-02-30, is refused rather than rolled over into the next month.
export function fromDateText(text: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!match) return undefined;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return undefined;
  }
  return date;
}

// A time of day written as text, "HH:MM" on a 24-hour clock, from the date's local time.
export function toTimeText(date: Date) {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

// The local moment a "YYYY-MM-DD" day and an "HH:MM" time name together, or undefined if either
// isn't one. A single-digit hour ("9:05") is accepted.
export function fromDateAndTimeText(dateText: string, timeText: string): Date | undefined {
  const day = fromDateText(dateText);
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeText.trim());
  if (!day || !match) return undefined;
  const [hours, minutes] = [Number(match[1]), Number(match[2])];
  if (hours > 23 || minutes > 59) return undefined;
  day.setHours(hours, minutes, 0, 0);
  return day;
}
