// The app's common measurements, in the order they're shown: sizes, then counts. Any other metric
// comes after them. The mobile app's observation form suggests the same ones in the same order
// (SUGGESTED_METRICS in mobile/src/features/observations/observation-form.ts): keep them in step.
const COMMON_METRICS = [
  "height",
  "width",
  "stem width",
  "leaf count",
  "flower count",
  "fruit count",
];

function rank(metricName: string) {
  const index = COMMON_METRICS.indexOf(metricName.trim().toLowerCase());
  return index === -1 ? COMMON_METRICS.length : index;
}

// The common measurements first, in COMMON_METRICS's order; then the rest by name. Sorted in code
// rather than in SQL, so the order doesn't depend on the database's collation.
export function compareMetricNames(a: string, b: string) {
  const byRank = rank(a) - rank(b);
  if (byRank !== 0) return byRank;
  return a < b ? -1 : a > b ? 1 : 0;
}
