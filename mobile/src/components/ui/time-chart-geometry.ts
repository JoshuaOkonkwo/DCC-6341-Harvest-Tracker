export type ChartPoint = {
  date: string;
  endDate: string;
  value: string;
  cumulative?: string;
  observedAt?: string;
  count: number;
};
export type ChartSeries = { id: string; label: string; points: ChartPoint[] };
export function chartValue(value: string) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}
export function formatChartValue(value: string | number, maximumFractionDigits?: number) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return value.toString();
  if (maximumFractionDigits !== undefined) {
    return numeric.toLocaleString(undefined, { maximumFractionDigits });
  }
  if (numeric !== 0 && (Math.abs(numeric) < 0.001 || Math.abs(numeric) >= 1e9))
    return numeric.toExponential(2);
  return numeric.toLocaleString(undefined, { maximumFractionDigits: 3 });
}
export function pointTime(point: ChartPoint, timeZone: string) {
  if (!point.observedAt)
    return (
      (Date.parse(`${point.date}T00:00:00Z`) + Date.parse(`${point.endDate}T23:59:59.999Z`)) / 2
    );
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(point.observedAt));
  const part = (kind: string) => Number(parts.find((p) => p.type === kind)?.value ?? 0);
  return (
    Date.parse(`${point.date}T00:00:00Z`) +
    (part("hour") * 3600 + part("minute") * 60 + part("second")) * 1000
  );
}
export function chartGeometry(
  series: ChartSeries[],
  from: string,
  to: string,
  timeZone: string,
  cumulative: boolean,
  width = 340,
) {
  const left = 52,
    right = 16,
    top = 16,
    bottom = 216;
  const start = Date.parse(`${from}T00:00:00Z`),
    end = Date.parse(`${to}T23:59:59.999Z`);
  const valueOf = (p: ChartPoint) => chartValue(cumulative ? (p.cumulative ?? p.value) : p.value);
  const maximum = Math.max(0, ...series.flatMap((s) => s.points.map(valueOf)));
  const scale = maximum > 0 ? maximum * 1.1 : 1;
  const x = (time: number) =>
    left +
    ((Math.min(end, Math.max(start, time)) - start) / Math.max(1, end - start)) *
      (width - left - right);
  const y = (value: number) => bottom - (Math.max(0, value) / scale) * (bottom - top);
  return {
    width,
    left,
    right,
    top,
    bottom,
    start,
    end,
    scale,
    x,
    y,
    series: series.map((s) => ({
      ...s,
      points: s.points.map((point) => ({
        point,
        x: x(
          cumulative && !point.observedAt
            ? Date.parse(`${point.endDate}T23:59:59.999Z`)
            : pointTime(point, timeZone),
        ),
        y: y(valueOf(point)),
      })),
    })),
  };
}
