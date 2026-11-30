import { StyleSheet, View } from "react-native";

import { Palette } from "@/constants/palette";

// "12 of 25 spaces planted": how full a bed is, out of every space on its grid.
export function spacesPlanted(planted: number, rows: number, columns: number) {
  const total = rows * columns;
  return `${planted} of ${total} ${total === 1 ? "space" : "spaces"} planted`;
}

type BedMiniGridProps = {
  rows: number;
  columns: number;
  // The cells unfinished plantings hold.
  plantedCells: { gridRow: number; gridColumn: number }[];
  // The width and height of the square the grid fits in.
  size?: number;
};

// A small picture of a bed's grid: each square is one space, dark green where something is planted.
// The grid keeps its shape inside a square, so a long bed looks long. Decorative: the count written
// beside it says the same for screen readers.
export function BedMiniGrid({ rows, columns, plantedCells, size = 56 }: BedMiniGridProps) {
  const longest = Math.max(rows, columns);
  const gap = longest > 8 ? 1 : 2;
  const cell = Math.max(2, Math.floor((size - gap * (longest - 1)) / longest));
  const planted = new Set(plantedCells.map((c) => `${c.gridRow}-${c.gridColumn}`));

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.frame, { width: size, height: size }]}
    >
      <View style={{ gap }}>
        {Array.from({ length: rows }, (_, r) => (
          <View key={r} style={[styles.row, { gap }]}>
            {Array.from({ length: columns }, (_, c) => (
              <View
                key={c}
                testID={planted.has(`${r + 1}-${c + 1}`) ? "mini-cell-planted" : "mini-cell-empty"}
                style={[
                  {
                    width: cell,
                    height: cell,
                    borderRadius: Math.min(3, cell / 3),
                  },
                  planted.has(`${r + 1}-${c + 1}`) ? styles.planted : styles.empty,
                ]}
              />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row" },
  planted: { backgroundColor: Palette.actionGreen },
  empty: { backgroundColor: Palette.greenHighlight },
});
