import { createGardenBed } from "../../../src/services/gardenBedService.js";
import { createPlanting as createPlantingService } from "../../../src/services/plantingService.js";

// Adds a bed through the service. Its grid is 5 by 5 unless the test gives a size.
export function addBed(
  userId: string,
  gardenId: string,
  input: { name: string; description?: string; gridRows?: number; gridColumns?: number },
) {
  return createGardenBed(userId, gardenId, { gridRows: 5, gridColumns: 5, ...input });
}

// Every planting has a cell, but many tests don't care which. This hands out the next free one in
// each bed, row by row, five to a row, which fits the 5 by 5 grid a test bed has.
const handedOut = new Map<string, number>();

export function nextCell(bedId: string) {
  const index = handedOut.get(bedId) ?? 0;
  handedOut.set(bedId, index + 1);
  return { gridRow: 1 + Math.floor(index / 5), gridColumn: 1 + (index % 5) };
}

type PlantingInput = Parameters<typeof createPlantingService>[2];

// The planting service, with a cell given to any planting that a test doesn't place itself.
export function createPlanting(
  userId: string,
  bedId: string,
  input: Omit<PlantingInput, "gridRow" | "gridColumn"> & { gridRow?: number; gridColumn?: number },
) {
  const cell =
    input.gridRow !== undefined && input.gridColumn !== undefined
      ? { gridRow: input.gridRow, gridColumn: input.gridColumn }
      : nextCell(bedId);
  return createPlantingService(userId, bedId, { ...input, ...cell });
}
