// How an observation reads on screen.

// "Apr 14, 2026, 9:30 AM", in the person's own time zone: an observation is a moment, not a day.
export function formatObservedAt(observedAt: string) {
  return new Date(observedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

// "Height: 18 cm", "Leaf count: 11". A count reads without its unit.
export function measurementLabel(measurement: { metricName: string; value: string; unit: string }) {
  const name =
    measurement.metricName.charAt(0).toLocaleUpperCase() + measurement.metricName.slice(1);
  const unit = measurement.unit.toLocaleLowerCase() === "count" ? "" : ` ${measurement.unit}`;
  return `${name}: ${measurement.value}${unit}`;
}
