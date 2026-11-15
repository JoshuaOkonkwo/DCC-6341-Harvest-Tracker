// How a harvest reads on screen.
import { formatPlantedOn } from "@/features/plantings/format";

// "Jun 10, 2026". A harvest's date is a calendar day stored at noon UTC, like a planting's, so it
// reads the same way and never shifts a day in the person's time zone.
export const formatHarvestedOn = formatPlantedOn;

// "3 lb", "2.5 bunches".
export function yieldLabel(harvest: { yieldQuantity: string; yieldUnit: string }) {
  return `${harvest.yieldQuantity} ${harvest.yieldUnit}`;
}
