import { fireEvent, render, screen } from "@testing-library/react-native";

import { cellFromParams, cellSize, GardenGrid } from "./garden-grid";
import type { GardenBed } from "./types";

function bed(overrides: Partial<GardenBed> = {}): GardenBed {
  return {
    id: "b-1",
    gardenId: "g-1",
    name: "Bed A",
    description: null,
    qrIdentifier: "qr-1",
    gridRow: 2,
    gridColumn: 3,
    createdByUserId: "u-1",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    ...overrides,
  };
}

const onOpenBed = jest.fn();
const onAddAt = jest.fn();

async function showGrid(props: Partial<React.ComponentProps<typeof GardenGrid>> = {}) {
  await render(
    <GardenGrid
      rows={3}
      columns={4}
      beds={[bed()]}
      canAdd
      onOpenBed={onOpenBed}
      onAddAt={onAddAt}
      {...props}
    />,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("GardenGrid", () => {
  it("shows a bed in the cell it sits in, by name", async () => {
    await showGrid();

    expect(screen.getByRole("button", { name: "Open Bed A, row 2, column 3" })).toBeTruthy();
    expect(screen.getByText("Bed A")).toBeTruthy();
  });

  it("opens a bed when its cell is pressed", async () => {
    await showGrid();

    await fireEvent.press(screen.getByRole("button", { name: "Open Bed A, row 2, column 3" }));

    expect(onOpenBed).toHaveBeenCalledWith(expect.objectContaining({ id: "b-1" }));
    expect(onAddAt).not.toHaveBeenCalled();
  });

  it("offers every empty cell for adding a bed, and tells which cell it is", async () => {
    await showGrid();

    // 3 rows by 4 columns is 12 cells, and one has the bed.
    expect(screen.getAllByRole("button", { name: /^Add bed at row/ })).toHaveLength(11);
    expect(screen.getByRole("button", { name: "Add bed at row 1, column 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add bed at row 3, column 4" })).toBeTruthy();
  });

  it("adds a bed at the empty cell that is pressed", async () => {
    await showGrid();

    await fireEvent.press(screen.getByRole("button", { name: "Add bed at row 3, column 2" }));

    expect(onAddAt).toHaveBeenCalledWith(3, 2);
    expect(onOpenBed).not.toHaveBeenCalled();
  });

  it("leaves empty cells as plain, unpressable cells for someone who can't add beds", async () => {
    await showGrid({ canAdd: false });

    expect(screen.queryByRole("button", { name: /^Add bed/ })).toBeNull();
    expect(screen.getByLabelText("Row 1, column 1, empty")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open Bed A, row 2, column 3" })).toBeTruthy();
  });

  it("shows several beds, each in its own cell", async () => {
    await showGrid({
      beds: [
        bed(),
        bed({ id: "b-2", name: "Herbs", gridRow: 1, gridColumn: 1 }),
        bed({ id: "b-3", name: "Beans", gridRow: 3, gridColumn: 4 }),
      ],
    });

    expect(screen.getByRole("button", { name: "Open Herbs, row 1, column 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open Beans, row 3, column 4" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Add bed at row/ })).toHaveLength(9);
  });

  it("draws a bed in the corners of the grid", async () => {
    await showGrid({
      beds: [
        bed({ id: "b-2", name: "First", gridRow: 1, gridColumn: 1 }),
        bed({ id: "b-3", name: "Last", gridRow: 3, gridColumn: 4 }),
      ],
    });

    expect(screen.getByRole("button", { name: "Open First, row 1, column 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open Last, row 3, column 4" })).toBeTruthy();
  });

  it("doesn't draw a bed whose cell is outside the grid, such as one the screen hasn't caught up with", async () => {
    await showGrid({ beds: [bed({ id: "b-3", name: "Far away", gridRow: 9, gridColumn: 9 })] });

    expect(screen.queryByText("Far away")).toBeNull();
    expect(screen.getAllByRole("button", { name: /^Add bed at row/ })).toHaveLength(12);
  });
});

describe("cellFromParams", () => {
  it("reads the row and column of a cell from an address", () => {
    expect(cellFromParams("2", "10")).toEqual({ row: 2, column: 10 });
  });

  it.each([
    ["no row", undefined, "2"],
    ["no column", "2", undefined],
    ["text instead of numbers", "two", "three"],
    ["a row of zero", "0", "1"],
    ["a fraction", "1.5", "1"],
    ["a negative column", "1", "-3"],
    ["an empty row", "", "1"],
  ])("gives no cell for %s, since a bed is only placed with both", (_name, row, column) => {
    expect(cellFromParams(row, column)).toBeUndefined();
  });
});

describe("cellSize", () => {
  it("shares the width between the columns, leaving a gap between them", () => {
    // 4 columns have 3 gaps of 4 px: (328 - 12) / 4.
    expect(cellSize(328, 4)).toBe(79);
  });

  it("never goes below the 44 px a finger needs, so a wide grid scrolls instead", () => {
    expect(cellSize(328, 13)).toBe(44);
    expect(cellSize(100, 5)).toBe(44);
  });
});
