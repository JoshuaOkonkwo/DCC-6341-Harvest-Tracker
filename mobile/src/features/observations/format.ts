// How an observation reads on screen.

// "Apr 14, 2026, 9:30 AM", in the person's own time zone: an observation is a moment, not a day.
export function formatObservedAt(observedAt: string) {
  return new Date(observedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

type MeasurementText = { metricName: string; value: string; unit: string };

// A measurement's parts for a row: { name: "Height", value: "18", unit: "cm", amount: "18 cm" }. A
// count reads without its unit: { name: "Leaf count", value: "11", unit: "", amount: "11" }.
export function measurementParts(measurement: MeasurementText) {
  const name =
    measurement.metricName.charAt(0).toLocaleUpperCase() + measurement.metricName.slice(1);
  const unit = measurement.unit.toLocaleLowerCase() === "count" ? "" : measurement.unit;
  return {
    name,
    value: measurement.value,
    unit,
    amount: unit ? `${measurement.value} ${unit}` : measurement.value,
  };
}

// "Height: 18 cm", "Leaf count: 11".
export function measurementLabel(measurement: MeasurementText) {
  const { name, amount } = measurementParts(measurement);
  return `${name}: ${amount}`;
}
