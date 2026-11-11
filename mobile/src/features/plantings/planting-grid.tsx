import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { Palette } from "@/constants/palette";

import { plantingTitle } from "./format";
import type { Planting } from "./types";

// The smallest a cell gets, so it can still be tapped. ui-spec.md uses 44 px for touch targets.
const MIN_CELL = 44;
export const GRID_GAP = 4;
// Space the screen leaves at each side of its content, and the widest it lets content get. See
// components/ui/screen.tsx.
const SCREEN_PADDING = 16;
const SCREEN_MAX_WIDTH = 800;

// How wide each cell is when `columns` of them, with a gap between, share `width`. Never below
// MIN_CELL: a grid with too many columns for that scrolls sideways instead.
export function cellSize(width: number, columns: number) {
  const shared = Math.floor((width - GRID_GAP * (columns - 1)) / columns);
  return Math.max(MIN_CELL, shared);
}

// The width a grid has on a screen `windowWidth` wide.
function gridWidth(windowWidth: number) {
  return Math.min(windowWidth, SCREEN_MAX_WIDTH) - SCREEN_PADDING * 2;
}

// How wide each cell of a bed's grid is on a screen `windowWidth` wide.
export function screenCellSize(windowWidth: number, columns: number) {
  return cellSize(gridWidth(windowWidth), columns);
}

// Whether a grid of this many columns is wider than the screen, so it scrolls sideways.
export function gridScrolls(windowWidth: number, columns: number) {
  const available = gridWidth(windowWidth);
  return cellSize(available, columns) * columns + GRID_GAP * (columns - 1) > available;
}

// The cell named by the row and column in a screen's address, if both are whole numbers from 1. A
// planting is only placed with both, so anything else gives no cell.
export function cellFromParams(row: string | undefined, column: string | undefined) {
  const toNumber = (text: string | undefined) =>
    text !== undefined && /^\d+$/.test(text) && Number(text) >= 1 ? Number(text) : undefined;
  const cell = { row: toNumber(row), column: toNumber(column) };
  return cell.row !== undefined && cell.column !== undefined
    ? { row: cell.row, column: cell.column }
    : undefined;
}

type PlantingGridProps = {
  rows: number;
  columns: number;
  // The bed's unfinished plantings: the ones that hold a cell.
  plantings: Planting[];
  // Whether empty cells can be pressed to add a planting there.
  canAdd: boolean;
  onOpen: (planting: Planting) => void;
  onAddAt: (row: number, column: number) => void;
};

// A bed's plantings laid out as its grid. A planting sits in its cell as a white card and opens when
// pressed. An empty cell has a dashed outline, and a "+" when a planting can be added there.
export function PlantingGrid({
  rows,
  columns,
  plantings,
  canAdd,
  onOpen,
  onAddAt,
}: PlantingGridProps) {
  const { width } = useWindowDimensions();
  const size = screenCellSize(width, columns);

  // Only the cells of the grid are drawn, so a planting whose cell is outside it (a list that hasn't
  // caught up with a resize) simply isn't shown.
  const byCell = new Map<string, Planting>();
  for (const planting of plantings)
    byCell.set(`${planting.gridRow}-${planting.gridColumn}`, planting);

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator>
      <View style={styles.grid}>
        {Array.from({ length: rows }, (_, rowIndex) => (
          <View key={rowIndex} style={styles.row}>
            {Array.from({ length: columns }, (_, columnIndex) => {
              const row = rowIndex + 1;
              const column = columnIndex + 1;
              const placed = byCell.get(`${row}-${column}`);
              const cell = { width: size, height: size };

              if (placed) {
                const title = plantingTitle(placed);
                return (
                  <Pressable
                    key={column}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${title}, row ${row}, column ${column}`}
                    onPress={() => onOpen(placed)}
                    style={({ pressed }) => [
                      styles.cell,
                      styles.filled,
                      cell,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text numberOfLines={2} style={styles.name}>
                      {placed.cropName}
                    </Text>
                  </Pressable>
                );
              }

              if (canAdd) {
                return (
                  <Pressable
                    key={column}
                    accessibilityRole="button"
                    accessibilityLabel={`Add planting at row ${row}, column ${column}`}
                    onPress={() => onAddAt(row, column)}
                    style={({ pressed }) => [
                      styles.cell,
                      styles.empty,
                      cell,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.plus}>+</Text>
                  </Pressable>
                );
              }

              return (
                <View
                  key={column}
                  accessible
                  accessibilityLabel={`Row ${row}, column ${column}, empty`}
                  style={[styles.cell, styles.empty, styles.emptyQuiet, cell]}
                />
              );
            })}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

// The look of a cell, shared with the grid used for arranging (arrange-grid.tsx).
export const cellStyles = StyleSheet.create({
  row: { flexDirection: "row", gap: GRID_GAP },
  cell: {
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    padding: 2,
  },
  // A filled cell is a white card, so it stands apart from the empty ones by more than color.
  filled: {
    backgroundColor: Palette.white,
    borderWidth: 1.5,
    borderColor: Palette.actionGreen,
    shadowColor: Palette.forest,
    shadowOpacity: 0.12,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  // An empty cell recedes: no fill, and a dashed outline like the photo-upload prompt.
  empty: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: Palette.supportingBorder,
  },
  name: {
    color: Palette.forest,
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
  },
});

const styles = StyleSheet.create({
  ...cellStyles,
  grid: { gap: GRID_GAP, paddingBottom: 4 },
  emptyQuiet: { borderColor: Palette.border },
  pressed: { backgroundColor: Palette.greenHighlight },
  plus: { color: Palette.leafGreen, fontSize: 18, fontWeight: "500" },
});
