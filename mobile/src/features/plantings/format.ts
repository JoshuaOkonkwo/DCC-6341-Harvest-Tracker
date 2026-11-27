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

// A row of a bed's grid as a letter: row 1 is "A". Beds have at most 13 rows (data-model.md), so
// the letters stay A to M.
export function rowLetter(row: number) {
  return String.fromCharCode(64 + row);
}

// A cell of a bed's grid by name, like a seed tray: rows are letters and columns numbers, so
// row 2, column 3 is "B3".
export function cellName(row: number, column: number) {
  return `${rowLetter(row)}${column}`;
}

// "30 seeds", "2.5 lb".
export function quantityLabel(planting: { initialQuantity: string; initialQuantityUnit: string }) {
  return `${planting.initialQuantity} ${planting.initialQuantityUnit}`;
}
