import { createGardenBed } from "../../../src/services/gardenBedService.js";

// Every bed has a cell, but many tests don't care which. This adds a bed through the service and,
// unless the test names a cell, gives it the next free one in that garden (row by row, five to a
// row, which fits the 5 by 5 grid a garden has unless a test says otherwise).
const handedOut = new Map<string, number>();

function nextCell(gardenId: string) {
  const index = handedOut.get(gardenId) ?? 0;
  handedOut.set(gardenId, index + 1);
  return { gridRow: 1 + Math.floor(index / 5), gridColumn: 1 + (index % 5) };
}

export function addBed(
  userId: string,
  gardenId: string,
  input: { name: string; description?: string; gridRow?: number; gridColumn?: number },
) {
  const cell =
    input.gridRow !== undefined && input.gridColumn !== undefined
      ? { gridRow: input.gridRow, gridColumn: input.gridColumn }
      : nextCell(gardenId);
  return createGardenBed(userId, gardenId, { ...input, ...cell });
}
