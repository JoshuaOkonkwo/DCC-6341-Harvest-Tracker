// Harvest dates are calendar days stored at noon UTC. The viewer's zone determines which
// calendar day is "today", not a time-zone shift of those stored dates.
export function dashboardPeriod(timeZone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  const today = `${part("year")}-${part("month")}-${part("day")}`;
  const sunday = new Date(`${today}T12:00:00Z`);
  sunday.setUTCDate(sunday.getUTCDate() - sunday.getUTCDay());
  return {
    today,
    weekStart: sunday.toISOString().slice(0, 10),
    monthStart: `${part("year")}-${part("month")}-01`,
  };
}
