// How an observation reads on screen.

// "Apr 14, 2026, 9:30 AM", in the person's own time zone: an observation is a moment, not a day.
export function formatObservedAt(observedAt: string) {
  return new Date(observedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

type MeasurementText = { metricName: string; value: string; unit: string };

// A measurement's name and amount apart, for a tile: { name: "Height", amount: "18 cm" }. A count
// reads without its unit: { name: "Leaf count", amount: "11" }.
export function measurementParts(measurement: MeasurementText) {
  const name =
    measurement.metricName.charAt(0).toLocaleUpperCase() + measurement.metricName.slice(1);
  const unit = measurement.unit.toLocaleLowerCase() === "count" ? "" : ` ${measurement.unit}`;
  return { name, amount: `${measurement.value}${unit}` };
}

// "Height: 18 cm", "Leaf count: 11".
export function measurementLabel(measurement: MeasurementText) {
  const { name, amount } = measurementParts(measurement);
  return `${name}: ${amount}`;
}
