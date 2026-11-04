// How a planting reads on screen.

// "Mar 15, 2026". The day is what was recorded (stored at noon UTC, see planting-form.ts), so it's
// shown in UTC and never shifts a day in the person's time zone.
export function formatPlantedOn(plantedAt: string) {
  return new Date(plantedAt).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });
}

// "Tomato (Cherokee Purple)", or just "Tomato" without a variety.
export function plantingTitle(planting: { cropName: string; variety: string | null }) {
  return planting.variety ? `${planting.cropName} (${planting.variety})` : planting.cropName;
}

// "30 seeds", "2.5 lb".
export function quantityLabel(planting: { initialQuantity: string; initialQuantityUnit: string }) {
  return `${planting.initialQuantity} ${planting.initialQuantityUnit}`;
}
