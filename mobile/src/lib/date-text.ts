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
