import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

import { measurementLabel, measurementParts } from "./format";
import type { ObservationMeasurement } from "./types";

// Up to this many show whole. Past it, they're folded to this many, with a button for the rest.
const SHOWN_FOLDED = 3;
// One row's height: 10 px above and below a 21 px line. Opened, the box grows to about six and a
// half rows and then scrolls inside, the half row showing there's more below.
const ROW_HEIGHT = 41;
const MAX_OPEN_HEIGHT = ROW_HEIGHT * 6.5;
// More than this many rows don't fit in MAX_OPEN_HEIGHT, so the opened list scrolls.
const SCROLLS_PAST = 6;

// An observation's measurements as rows, the name on the left and the value on the right
// with its unit quieter ("18 cm"), divided by thin lines. They come in the API's order, the common
// ones first, so a folded list always starts with them. More than three fold behind "Show all";
// opened, a long list scrolls inside the box rather than stretching the card.
export function MeasurementList({ measurements }: { measurements: ObservationMeasurement[] }) {
  const [expanded, setExpanded] = useState(false);
  const folds = measurements.length > SHOWN_FOLDED;
  const shown = folds && !expanded ? measurements.slice(0, SHOWN_FOLDED) : measurements;
  // With no box around the list, a line above and below marks where a scrolling list starts and
  // ends, so a cut-off row reads as "more below" rather than the end of the card.
  const scrolls = expanded && measurements.length > SCROLLS_PAST;

  if (measurements.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <ScrollView
        style={[styles.list, { maxHeight: MAX_OPEN_HEIGHT }, scrolls && styles.framed]}
        scrollEnabled={expanded}
        // Android: lets the box scroll inside the page's own scrolling.
        nestedScrollEnabled
        showsVerticalScrollIndicator
      >
        {shown.map((measurement, index) => {
          const { name, value, unit } = measurementParts(measurement);
          return (
            <View
              key={measurement.id}
              accessible
              accessibilityLabel={measurementLabel(measurement)}
              style={[styles.row, index > 0 && styles.divided]}
            >
              <Text style={styles.name}>{name}</Text>
              <Text style={styles.value}>
                {value}
                {unit ? <Text style={styles.unit}>{` ${unit}`}</Text> : null}
              </Text>
            </View>
          );
        })}
      </ScrollView>
      {folds ? (
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setExpanded(!expanded)}>
          <Text style={styles.toggle}>
            {expanded ? "Show less" : `Show all ${measurements.length} measurements`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6, alignItems: "stretch" },
  list: { flexGrow: 0 },
  framed: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: Palette.supportingBorder,
  },
  row: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 10,
  },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Palette.supportingBorder },
  name: { flexShrink: 1, color: Palette.secondaryText, fontSize: 14 },
  // Even-width digits, so values line up down the right edge.
  value: {
    color: Palette.forest,
    fontSize: 15,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
    textAlign: "right",
  },
  unit: { color: Palette.secondaryText, fontSize: 13, fontWeight: "400" },
  toggle: { color: Palette.actionGreen, fontSize: 14, fontWeight: "600", lineHeight: 21 },
});
