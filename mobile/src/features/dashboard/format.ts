// Keep a small positive harvest visible after conversion to kg instead of rounding it to zero.
export function formatHarvestQuantity(quantity: number) {
  return quantity.toLocaleString(
    undefined,
    quantity > 0 && quantity < 0.01
      ? { maximumSignificantDigits: 2 }
      : { maximumFractionDigits: 2 },
  );
}

// Whole calendar days from `date` to `now`, in the phone's time zone.
function daysBefore(date: Date, now: Date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((today.getTime() - start.getTime()) / 86400000);
}

function shortDate(date: Date) {
  return date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

// "Today", "Yesterday", or a short date such as "Mon, Nov 12", for a calendar day (YYYY-MM-DD).
export function formatDay(day: string, now: Date) {
  const [year, month, date] = day.split("-").map(Number);
  const local = new Date(year!, month! - 1, date!);
  const days = daysBefore(local, now);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return shortDate(local);
}

// When something happened, to end a sentence: "today", "yesterday", "3 days ago", or "on" a short
// date once it's more than a week back. `at` is an ISO 8601 timestamp.
export function formatAgo(at: string, now: Date) {
  const date = new Date(at);
  const days = daysBefore(date, now);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return `on ${shortDate(date)}`;
}

// Sunday of this week, through today, as YYYY-MM-DD days: the week the yield card totals.
export function thisWeek(now: Date) {
  const sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
  return { from: dayText(sunday), to: dayText(now) };
}

function dayText(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
