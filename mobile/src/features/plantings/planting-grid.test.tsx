import { fireEvent, render, screen } from "@testing-library/react-native";

import { cellFromParams, cellSize, gridScrolls, PlantingGrid } from "./planting-grid";
import type { Planting } from "./types";

function planting(overrides: Partial<Planting> = {}): Planting {
  return {
    id: "p-1",
    gardenBedId: "b-1",
    cropName: "Tomato",
    variety: null,
    cropCategory: "fruiting" as const,
    plantingMethod: "seed" as const,
    plantedAt: "2026-03-15T12:00:00.000Z",
    initialQuantity: "6",
    initialQuantityUnit: "plants",
    notes: null,
    gridRow: 2,
    gridColumn: 3,
    status: "active",
    endedAt: null,
    createdByUserId: "u-1",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    ...overrides,
  };
}

const onOpen = jest.fn();
const onAddAt = jest.fn();

async function showGrid(props: Partial<React.ComponentProps<typeof PlantingGrid>> = {}) {
  await render(
    <PlantingGrid
      rows={3}
      columns={4}
      plantings={[planting()]}
      canAdd
      onOpen={onOpen}
      onAddAt={onAddAt}
      {...props}
    />,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("PlantingGrid", () => {
  it("shows a planting in its cell, by crop", async () => {
    await showGrid();

    expect(screen.getByRole("button", { name: "Open Tomato, row 2, column 3" })).toBeTruthy();
    expect(screen.getByText("Tomato")).toBeTruthy();
  });

  it("names the variety too, for screen readers", async () => {
    await showGrid({ plantings: [planting({ variety: "Roma" })] });

    expect(
      screen.getByRole("button", { name: "Open Tomato (Roma), row 2, column 3" }),
    ).toBeTruthy();
  });

  it("opens a planting when its cell is pressed", async () => {
    await showGrid();

    await fireEvent.press(screen.getByRole("button", { name: "Open Tomato, row 2, column 3" }));

    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: "p-1" }));
    expect(onAddAt).not.toHaveBeenCalled();
  });

  it("offers every empty cell for adding a planting, and adds at the one pressed", async () => {
    await showGrid();

    expect(screen.getAllByRole("button", { name: /^Add planting at row/ })).toHaveLength(11);
    await fireEvent.press(screen.getByRole("button", { name: "Add planting at row 3, column 2" }));

    expect(onAddAt).toHaveBeenCalledWith(3, 2);
  });

  it("leaves empty cells unpressable for someone who can't add plantings", async () => {
    await showGrid({ canAdd: false });

    expect(screen.queryByRole("button", { name: /^Add planting/ })).toBeNull();
    expect(screen.getByLabelText("Row 1, column 1, empty")).toBeTruthy();
  });

  it("doesn't draw a planting whose cell is outside the grid", async () => {
    await showGrid({ plantings: [planting({ cropName: "Far away", gridRow: 9, gridColumn: 9 })] });

    expect(screen.queryByText("Far away")).toBeNull();
    expect(screen.getAllByRole("button", { name: /^Add planting at row/ })).toHaveLength(12);
  });

  it("draws a filled cell differently from an empty one, not only by color", async () => {
    await showGrid();

    const filled = screen.getByRole("button", { name: "Open Tomato, row 2, column 3" });
    const empty = screen.getByRole("button", { name: "Add planting at row 1, column 1" });
    const styleOf = (element: { props: Record<string, unknown> }) =>
      Object.assign({}, ...[element.props.style].flat(3).filter(Boolean));

    expect(styleOf(filled).borderStyle).toBeUndefined();
    expect(styleOf(empty).borderStyle).toBe("dashed");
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
  ])("gives no cell for %s", (_name, row, column) => {
    expect(cellFromParams(row, column)).toBeUndefined();
  });
});

describe("cellSize and gridScrolls", () => {
  it("shares the width between the columns, leaving a gap between them", () => {
    expect(cellSize(328, 4)).toBe(79);
  });

  it("never goes below the 44 px a finger needs, so a wide grid scrolls instead", () => {
    expect(cellSize(328, 13)).toBe(44);
    expect(gridScrolls(390, 13)).toBe(true);
    expect(gridScrolls(390, 5)).toBe(false);
    expect(gridScrolls(1280, 13)).toBe(false);
  });
});
