import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { Palette } from "@/constants/palette";

import { cellName, plantingTitle } from "./format";
import { cellStyles, ColumnLabels, GRID_GAP, RowLabel, screenCellSize } from "./planting-grid";
import type { Planting } from "./types";

// How long a finger rests on a planting before it can be dragged, so a quick swipe still scrolls.
const HOLD_MS = 250;

export type Cell = { row: number; column: number };

const sameCell = (a: Cell | undefined, b: Cell | undefined) =>
  a?.row === b?.row && a?.column === b?.column;

type ArrangeGridProps = {
  rows: number;
  columns: number;
  plantings: Planting[];
  // Where each planting is while arranging, which may differ from where it was saved.
  cells: Map<string, Cell>;
  // Puts a planting in a cell. If another planting is there, the two swap.
  onPlace: (plantingId: string, cell: Cell) => void;
  onDelete: (planting: Planting) => void;
};

// A bed's grid while it is being arranged. Plantings wiggle, unless Reduce Motion is on, to show
// they can move. A planting moves by being dragged after a short hold, or by tapping it and then the
// cell it should go to, which also works with a screen reader. Dropping on another planting swaps
// the two. Each planting has a delete badge.
export function ArrangeGrid({
  rows,
  columns,
  plantings,
  cells,
  onPlace,
  onDelete,
}: ArrangeGridProps) {
  const { width } = useWindowDimensions();
  const size = screenCellSize(width, columns);
  const [selectedId, setSelectedId] = useState<string>();
  // The cell a drag is over, highlighted, and the row the dragged planting started in.
  const [target, setTarget] = useState<Cell>();
  const [dragRow, setDragRow] = useState<number>();

  const byCell = new Map<string, Planting>();
  for (const planting of plantings) {
    const cell = cells.get(planting.id);
    if (cell) byCell.set(`${cell.row}-${cell.column}`, planting);
  }
  const selected = plantings.find((p) => p.id === selectedId);

  // Returns whether the planting changed cells.
  function place(plantingId: string, cell: Cell) {
    setSelectedId(undefined);
    setTarget(undefined);
    if (sameCell(cells.get(plantingId), cell)) return false;
    onPlace(plantingId, cell);
    return true;
  }

  // The cell a drag that started at `from` and moved by (dx, dy) is over, kept inside the grid.
  function cellUnder(from: Cell, dx: number, dy: number): Cell {
    const step = size + GRID_GAP;
    const clamp = (value: number, max: number) => Math.min(max, Math.max(1, value));
    return {
      row: clamp(from.row + Math.round(dy / step), rows),
      column: clamp(from.column + Math.round(dx / step), columns),
    };
  }

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator>
      <View style={styles.grid}>
        <ColumnLabels columns={columns} size={size} />
        {Array.from({ length: rows }, (_, rowIndex) => (
          // The dragged planting's row is raised, so the planting passes over the rows after it.
          <View
            key={rowIndex}
            style={[cellStyles.row, dragRow === rowIndex + 1 && styles.raisedRow]}
          >
            <RowLabel row={rowIndex + 1} size={size} />
            {Array.from({ length: columns }, (_, columnIndex) => {
              const cell = { row: rowIndex + 1, column: columnIndex + 1 };
              const placed = byCell.get(`${cell.row}-${cell.column}`);
              const isTarget = sameCell(target, cell);
              const box = { width: size, height: size };

              if (placed) {
                return (
                  <ArrangeCell
                    key={cell.column}
                    planting={placed}
                    cell={cell}
                    box={box}
                    selected={placed.id === selectedId}
                    highlighted={isTarget}
                    onTap={() => {
                      if (!selected) setSelectedId(placed.id);
                      else if (selected.id === placed.id) setSelectedId(undefined);
                      else place(selected.id, cell);
                    }}
                    onDragStart={() => setDragRow(cell.row)}
                    onDragMove={(dx, dy) => {
                      const over = cellUnder(cell, dx, dy);
                      // Only a new cell re-renders the grid, not every movement of the finger.
                      setTarget((current) => (sameCell(current, over) ? current : over));
                    }}
                    onDrop={(dx, dy) => place(placed.id, cellUnder(cell, dx, dy))}
                    onDragDone={() => {
                      setTarget(undefined);
                      setDragRow(undefined);
                    }}
                    onDelete={() => onDelete(placed)}
                  />
                );
              }

              return (
                <Pressable
                  key={cell.column}
                  accessibilityRole="button"
                  accessibilityLabel={
                    selected
                      ? `Move ${plantingTitle(selected)} to ${cellName(cell.row, cell.column)}`
                      : `${cellName(cell.row, cell.column)}, empty`
                  }
                  disabled={!selected}
                  onPress={() => selected && place(selected.id, cell)}
                  style={[cellStyles.cell, cellStyles.empty, box, isTarget && styles.target]}
                />
              );
            })}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

type ArrangeCellProps = {
  planting: Planting;
  cell: Cell;
  box: { width: number; height: number };
  selected: boolean;
  highlighted: boolean;
  onTap: () => void;
  onDragStart: () => void;
  onDragMove: (dx: number, dy: number) => void;
  // Returns whether the planting changed cells.
  onDrop: (dx: number, dy: number) => boolean;
  // Called when a drag ends, dropped or not.
  onDragDone: () => void;
  onDelete: () => void;
};

function ArrangeCell({
  planting,
  cell,
  box,
  selected,
  highlighted,
  onTap,
  onDragStart,
  onDragMove,
  onDrop,
  onDragDone,
  onDelete,
}: ArrangeCellProps) {
  const reduceMotion = useReducedMotion();
  const tilt = useSharedValue(0);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const [dragging, setDragging] = useState(false);
  const title = plantingTitle(planting);

  useEffect(() => {
    if (reduceMotion) return;
    tilt.set(
      withRepeat(
        withSequence(withTiming(-1.5, { duration: 110 }), withTiming(1.5, { duration: 110 })),
        -1,
        true,
      ),
    );
    return () => {
      cancelAnimation(tilt);
      tilt.set(0);
    };
  }, [reduceMotion, tilt]);

  const moving = useAnimatedStyle(() => ({
    transform: [
      { translateX: dragX.get() },
      { translateY: dragY.get() },
      { rotate: `${tilt.get()}deg` },
    ],
  }));

  // Runs on the JavaScript thread, so the grid can follow along with plain state.
  const drag = usePanGesture({
    activateAfterLongPress: HOLD_MS,
    runOnJS: true,
    onActivate: () => {
      setDragging(true);
      onDragStart();
    },
    onUpdate: (event) => {
      dragX.set(event.translationX);
      dragY.set(event.translationY);
      onDragMove(event.translationX, event.translationY);
    },
    onDeactivate: (event) => {
      // A planting that landed in another cell is drawn there now, so this cell snaps back at once
      // (it may already show the planting it swapped with). Otherwise it slides back.
      if (!event.canceled && onDrop(event.translationX, event.translationY)) {
        dragX.set(0);
        dragY.set(0);
      } else {
        dragX.set(withTiming(0, { duration: 120 }));
        dragY.set(withTiming(0, { duration: 120 }));
      }
      setDragging(false);
      onDragDone();
    },
  });

  return (
    <GestureDetector gesture={drag}>
      <Animated.View style={[box, moving, dragging && styles.lifted]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title}, ${cellName(cell.row, cell.column)}${selected ? ", chosen" : ""}`}
          accessibilityHint="Choose it, then choose where it should go."
          accessibilityState={{ selected }}
          onPress={onTap}
          style={[
            cellStyles.cell,
            cellStyles.filled,
            box,
            selected && styles.selected,
            highlighted && styles.target,
          ]}
        >
          <Text numberOfLines={2} style={cellStyles.name}>
            {planting.cropName}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Delete ${title}`}
          hitSlop={6}
          onPress={onDelete}
          style={styles.badge}
        >
          <Text style={styles.badgeText}>×</Text>
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  // Room for the delete badges, which sit over the cells' corners.
  grid: { gap: GRID_GAP, padding: 6 },
  raisedRow: { zIndex: 10 },
  selected: { borderWidth: 3, borderColor: Palette.deepGreen },
  target: { backgroundColor: Palette.selectedGreen, borderColor: Palette.actionGreen },
  lifted: {
    zIndex: 10,
    shadowColor: Palette.forest,
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  badge: {
    position: "absolute",
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Palette.destructive,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: Palette.white, fontSize: 13, fontWeight: "700", lineHeight: 15 },
});
