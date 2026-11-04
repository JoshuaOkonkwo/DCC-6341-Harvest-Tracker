import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { Palette } from "@/constants/palette";

import type { GardenBed } from "./types";

// The smallest a cell gets, so it can still be tapped. ui-spec.md uses 44 px for touch targets.
const MIN_CELL = 44;
const GAP = 4;
// Space the screen leaves at each side of its content, and the widest it lets content get. See
// components/ui/screen.tsx.
const SCREEN_PADDING = 16;
const SCREEN_MAX_WIDTH = 800;

// How wide each cell is when `columns` of them, with a gap between, share `width`. Never below
// MIN_CELL: a grid with too many columns for that scrolls sideways instead.
export function cellSize(width: number, columns: number) {
  const shared = Math.floor((width - GAP * (columns - 1)) / columns);
  return Math.max(MIN_CELL, shared);
}

// The cell named by the row and column in a screen's address, if both are whole numbers from 1. A
// bed is only placed with both, so anything else gives no cell.
export function cellFromParams(row: string | undefined, column: string | undefined) {
  const toNumber = (text: string | undefined) =>
    text !== undefined && /^\d+$/.test(text) && Number(text) >= 1 ? Number(text) : undefined;
  const cell = { row: toNumber(row), column: toNumber(column) };
  return cell.row !== undefined && cell.column !== undefined
    ? { row: cell.row, column: cell.column }
    : undefined;
}

type GardenGridProps = {
  rows: number;
  columns: number;
  beds: GardenBed[];
  // Whether empty cells can be pressed to add a bed there.
  canAdd: boolean;
  onOpenBed: (bed: GardenBed) => void;
  onAddAt: (row: number, column: number) => void;
};

// A garden's beds laid out as its grid. A bed sits in its cell and opens when pressed; an empty
// cell shows a "+" and adds a bed there. This is the only place a bed is added from.
export function GardenGrid({ rows, columns, beds, canAdd, onOpenBed, onAddAt }: GardenGridProps) {
  const { width } = useWindowDimensions();
  const available = Math.min(width, SCREEN_MAX_WIDTH) - SCREEN_PADDING * 2;
  const size = cellSize(available, columns);

  // Only the cells of the grid are drawn, so a bed whose cell is outside it (a list that hasn't
  // caught up with a resize) simply isn't shown.
  const byCell = new Map<string, GardenBed>();
  for (const bed of beds) byCell.set(`${bed.gridRow}-${bed.gridColumn}`, bed);

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={styles.grid}>
        {Array.from({ length: rows }, (_, rowIndex) => (
          <View key={rowIndex} style={styles.row}>
            {Array.from({ length: columns }, (_, columnIndex) => {
              const row = rowIndex + 1;
              const column = columnIndex + 1;
              const placed = byCell.get(`${row}-${column}`);
              const cell = { width: size, height: size };

              if (placed) {
                return (
                  <Pressable
                    key={column}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${placed.name}, row ${row}, column ${column}`}
                    onPress={() => onOpenBed(placed)}
                    style={({ pressed }) => [
                      styles.cell,
                      styles.bed,
                      cell,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text numberOfLines={2} style={styles.bedName}>
                      {placed.name}
                    </Text>
                  </Pressable>
                );
              }

              if (canAdd) {
                return (
                  <Pressable
                    key={column}
                    accessibilityRole="button"
                    accessibilityLabel={`Add bed at row ${row}, column ${column}`}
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
                  style={[styles.cell, styles.empty, cell]}
                />
              );
            })}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grid: { gap: GAP },
  row: { flexDirection: "row", gap: GAP },
  cell: {
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 2,
  },
  bed: { backgroundColor: Palette.selectedGreen, borderColor: Palette.actionGreen },
  empty: { backgroundColor: Palette.paleGreen, borderColor: Palette.border },
  pressed: { backgroundColor: Palette.greenHighlight },
  bedName: {
    color: Palette.forest,
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
  },
  plus: { color: Palette.actionGreen, fontSize: 20, fontWeight: "500" },
});
