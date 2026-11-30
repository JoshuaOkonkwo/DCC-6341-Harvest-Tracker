import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { Palette } from "@/constants/palette";
import {
  chartGeometry,
  chartValue,
  compactChartValue,
  formatChartValue,
  fullDay,
  shortDay,
  type ChartPoint,
  type ChartSeries,
} from "./time-chart-geometry";

type Props = {
  series: ChartSeries[];
  from: string;
  to: string;
  timeZone: string;
  unit: string;
  mode: "line" | "bars";
  cumulative?: boolean;
  label: string;
  // Lists the lines under the chart. A screen that lists the series itself, each with its swatch
  // (SeriesSwatch), turns it off.
  legend?: boolean;
};
const colors = [Palette.actionGreen, Palette.information, Palette.warningText];
// The second and third lines are dashed and dotted, so they're told apart without color too.
const dashes = [undefined, "6 4", "2 3"];

// A short sample of a series' line, the way the chart draws it, for a legend.
export function SeriesSwatch({ index }: { index: number }) {
  return (
    <Svg width={24} height={6} accessibilityElementsHidden importantForAccessibility="no">
      <Line
        x1={1}
        y1={3}
        x2={23}
        y2={3}
        stroke={colors[index % colors.length]}
        strokeWidth={2.5}
        strokeDasharray={dashes[index % dashes.length]}
      />
    </Svg>
  );
}
export function TimeChart({
  series,
  from,
  to,
  timeZone,
  unit,
  mode,
  cumulative = false,
  label,
  legend = true,
}: Props) {
  const [width, setWidth] = useState(340);
  const [selected, setSelected] = useState<{ series: ChartSeries; point: ChartPoint } | null>(null);
  const [table, setTable] = useState(false);
  const geometry = chartGeometry(series, from, to, timeZone, cumulative, Math.max(240, width));
  const exact = (v: string) =>
    v.includes(".") ? v.replace(/0+$/, " ").trim().replace(/\.$/, "") : v;
  const displayValue = (value: string, harvest: boolean) =>
    harvest ? formatChartValue(value, 2) : exact(value);
  const details = (s: ChartSeries, p: ChartPoint) =>
    `${s.label}: ${p.observedAt ? new Date(p.observedAt).toLocaleString(undefined, { timeZone }) : p.date === p.endDate ? p.date : `${p.date} to ${p.endDate}`}. ${displayValue(p.value, p.cumulative !== undefined)} ${unit}${p.cumulative !== undefined ? `. Total ${displayValue(p.cumulative, true)} ${unit}` : ""}. ${p.count} record${p.count === 1 ? "" : "s"}.`;
  // When a value is from: its day, its week, or the time of the observation. Short in the box between
  // the arrows ("Jan 3", the year only when it isn't this year); in full in the list of every value
  // ("January 3, 2026").
  const when = (p: ChartPoint, full = false) => {
    const day = full ? fullDay : shortDay;
    if (!p.observedAt) {
      return p.date === p.endDate ? day(p.date) : `${day(p.date)} – ${day(p.endDate)}`;
    }
    const at = new Date(p.observedAt);
    const year = Number(at.toLocaleString("en-US", { timeZone, year: "numeric" }));
    return at.toLocaleString(undefined, {
      timeZone,
      month: full ? "long" : "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      ...(!full && year === new Date().getFullYear() ? {} : { year: "numeric" }),
    });
  };
  // A value for show, shortened from a million up so a huge amount still fits its line.
  const shown = (value: string, harvest: boolean) =>
    Math.abs(Number(value)) >= 1e6 ? compactChartValue(value) : displayValue(value, harvest);
  // The line under a value: the running total for harvests, or which planting when there are several.
  const aside = (s: ChartSeries, p: ChartPoint) =>
    p.cumulative !== undefined
      ? `Total ${shown(p.cumulative, true)} ${unit}`
      : series.length > 1
        ? s.label
        : undefined;
  // Bars fill most of their slot, so a few harvests in a month still read as bars.
  const barWidth = (count: number) =>
    Math.max(
      2,
      Math.min(24, ((geometry.width - geometry.left - geometry.right) / Math.max(1, count)) * 0.85),
    );
  // Retain empty buckets in the plotted line, but browse only actual harvest amounts.
  const points = series.flatMap((s) =>
    s.points
      .filter((p) => p.cumulative === undefined || (p.count > 0 && chartValue(p.value) > 0))
      .map((p) => ({ series: s, point: p })),
  );
  const selectedIndex = selected
    ? points.findIndex(
        (p) =>
          p.series.id === selected.series.id &&
          p.point.date === selected.point.date &&
          p.point.observedAt === selected.point.observedAt,
      )
    : -1;
  const currentSelection = selectedIndex >= 0 ? points[selectedIndex] : undefined;
  const selectedSeries = geometry.series.find((s) => s.id === currentSelection?.series.id);
  const selectedPoint = selectedSeries?.points.find((p) => p.point === currentSelection?.point);
  const selectedLabel = currentSelection
    ? `${shown(cumulative ? (currentSelection.point.cumulative ?? currentSelection.point.value) : currentSelection.point.value, currentSelection.point.cumulative !== undefined)} ${unit}`
    : "";
  const tooltipWidth = Math.min(
    geometry.width - geometry.left - geometry.right,
    Math.max(72, selectedLabel.length * 7 + 20),
  );
  const tooltipLeft = selectedPoint
    ? Math.max(
        geometry.left,
        Math.min(
          selectedPoint.x - tooltipWidth / 2,
          geometry.width - geometry.right - tooltipWidth,
        ),
      )
    : 0;
  const tooltipTop = selectedPoint ? Math.max(0, selectedPoint.y - 42) : 0;
  const ticks = Array.from({ length: 4 }, (_, i) => (geometry.scale * i) / 3);
  return (
    <View
      style={styles.container}
      onLayout={(e) => setWidth(Math.max(240, e.nativeEvent.layout.width))}
    >
      <View>
        <Svg
          width="100%"
          height={250}
          viewBox={`0 0 ${geometry.width} 250`}
          accessibilityLabel={label}
          accessibilityRole="image"
        >
          {ticks.map((tick, i) => (
            <ViewlessGrid
              key={i}
              tick={tick}
              y={geometry.y(tick)}
              left={geometry.left}
              right={geometry.width - geometry.right}
            />
          ))}
          {geometry.series.map((s, index) => {
            const color = colors[index % colors.length];
            const path = s.points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
            const baseline =
              cumulative && s.points.length
                ? `M${geometry.left},${geometry.bottom} L${s.points[0]!.x},${s.points[0]!.y} `
                : "";
            return (
              <G key={s.id}>
                {mode === "line" && s.points.length ? (
                  <Path
                    testID={`line-${s.id}`}
                    d={baseline + path.replace(baseline ? /^M/ : /^$/, "L")}
                    fill="none"
                    stroke={color}
                    strokeWidth={2.5}
                    strokeDasharray={dashes[index % dashes.length]}
                  />
                ) : null}
                {s.points.map((p, i) =>
                  mode === "bars" ? (
                    <Rect
                      key={i}
                      testID={`bar-${s.id}-${i}`}
                      x={p.x - barWidth(s.points.length) / 2}
                      y={p.y}
                      width={barWidth(s.points.length)}
                      height={geometry.bottom - p.y}
                      fill={color}
                      rx={2}
                      onPress={() => setSelected({ series: series[index]!, point: p.point })}
                    />
                  ) : !cumulative || p.y !== (s.points[i - 1]?.y ?? geometry.bottom) ? (
                    <Circle
                      key={i}
                      testID={`point-${s.id}-${i}`}
                      cx={p.x}
                      cy={p.y}
                      r={s.points.length === 1 ? 5 : 3.5}
                      fill={color}
                      stroke={Palette.white}
                      strokeWidth={1.5}
                      onPress={() => setSelected({ series: series[index]!, point: p.point })}
                    />
                  ) : null,
                )}
              </G>
            );
          })}
          {selectedPoint ? (
            <Circle
              testID="selected-value-marker"
              cx={selectedPoint.x}
              cy={selectedPoint.y}
              r={6}
              fill={Palette.white}
              stroke={colors[geometry.series.indexOf(selectedSeries!) % colors.length]}
              strokeWidth={2.5}
              pointerEvents="none"
            />
          ) : null}
          {[0, 0.5, 1].map((fraction) => {
            const date = new Date(geometry.start + (geometry.end - geometry.start) * fraction);
            return (
              <SvgText
                key={fraction}
                x={geometry.x(date.getTime())}
                y={242}
                fill={Palette.secondaryText}
                fontSize={10}
                textAnchor={fraction === 0 ? "start" : fraction === 1 ? "end" : "middle"}
              >
                {date.toLocaleDateString(undefined, {
                  timeZone: "UTC",
                  month: "short",
                  day: "numeric",
                })}
              </SvgText>
            );
          })}
        </Svg>
        {selectedPoint ? (
          <View
            testID="selected-value-tooltip"
            pointerEvents="none"
            style={[styles.tooltip, { left: tooltipLeft, top: tooltipTop, width: tooltipWidth }]}
          >
            <Text numberOfLines={1} style={styles.tooltipText}>
              {selectedLabel}
            </Text>
          </View>
        ) : null}
      </View>
      {legend && series.length > 1
        ? series.map((s, i) => (
            <Text key={s.id} style={{ color: colors[i % colors.length], fontSize: 12 }}>
              {i + 1}. {s.label} ({i === 0 ? "solid" : i === 1 ? "dashed" : "dotted"})
            </Text>
          ))
        : null}
      {/* The chosen value in a box, with an arrow either side to step through the values without
          touching the chart. Screen readers hear the whole sentence. */}
      <View style={styles.readout}>
        {points.length ? (
          <StepButton
            direction="back"
            label="Previous value"
            // At the first value there's nothing before it. With nothing chosen, it starts at the
            // latest.
            disabled={selectedIndex === 0}
            onPress={() =>
              setSelected(points[selectedIndex < 0 ? points.length - 1 : selectedIndex - 1]!)
            }
          />
        ) : null}
        <View style={styles.readoutBox}>
          {currentSelection ? (
            <ValueLine
              accessibilityLiveRegion="polite"
              label={details(currentSelection.series, currentSelection.point)}
              when={when(currentSelection.point)}
              value={`${shown(currentSelection.point.value, currentSelection.point.cumulative !== undefined)} ${unit}`}
              aside={aside(currentSelection.series, currentSelection.point)}
            />
          ) : (
            <Text style={styles.hint}>Tap a point or bar to see its value.</Text>
          )}
        </View>
        {points.length ? (
          <StepButton
            direction="forward"
            label="Next value"
            // At the last value there's nothing after it. With nothing chosen, it starts at the
            // earliest.
            disabled={selectedIndex === points.length - 1}
            onPress={() => setSelected(points[selectedIndex + 1]!)}
          />
        ) : null}
      </View>
      {/* Every value as text, for reading exact numbers, and for screen readers, which can't read
          the drawing. */}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: table }}
        hitSlop={8}
        onPress={() => setTable((v) => !v)}
        style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}
      >
        <Text style={styles.toggleText}>{table ? "Hide values" : "List all values"}</Text>
      </Pressable>
      {table ? (
        <View accessibilityLabel={`${label}, every value`}>
          {points.length ? (
            points.map(({ series: s, point: p }, i) => (
              <View key={`${s.id}-${i}`} style={[styles.row, i > 0 && styles.divided]}>
                <ValueLine
                  label={details(s, p)}
                  when={when(p, true)}
                  value={`${shown(p.value, p.cumulative !== undefined)} ${unit}`}
                  aside={aside(s, p)}
                />
              </View>
            ))
          ) : (
            <Text style={styles.hint}>No values in this range.</Text>
          )}
        </View>
      ) : null}
    </View>
  );
}
// One value on one line, across the width: when on the left, the amount in bold, and a quieter
// note (the running total, or the planting) at the right. Screen readers hear it as one sentence
// (label).
function ValueLine({
  label,
  when,
  value,
  aside,
  accessibilityLiveRegion,
}: {
  label: string;
  when: string;
  value: string;
  aside?: string;
  accessibilityLiveRegion?: "polite";
}) {
  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityLiveRegion={accessibilityLiveRegion}
      style={styles.valueLine}
    >
      <Text style={styles.when}>{when}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.value}>
        {value}
      </Text>
      {aside ? (
        <Text numberOfLines={2} style={styles.aside}>
          {aside}
        </Text>
      ) : null}
    </View>
  );
}
// A filled green circle with a chevron, stepping to the previous or next value. 36 points across,
// with a 44-point touch area. Greyed out at the end it can't go past.
function StepButton({
  direction,
  label,
  disabled = false,
  onPress,
}: {
  direction: "back" | "forward";
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [
        styles.step,
        disabled && styles.stepDisabled,
        pressed && styles.pressed,
      ]}
    >
      <Ionicons
        name={direction === "back" ? "chevron-back" : "chevron-forward"}
        size={20}
        color={Palette.white}
      />
    </Pressable>
  );
}
function ViewlessGrid({
  tick,
  y,
  left,
  right,
}: {
  tick: number;
  y: number;
  left: number;
  right: number;
}) {
  return (
    <G>
      <Line x1={left} y1={y} x2={right} y2={y} stroke={Palette.border} />
      <SvgText x={left - 8} y={y + 4} fill={Palette.secondaryText} fontSize={10} textAnchor="end">
        {compactChartValue(tick, 1)}
      </SvgText>
    </G>
  );
}
const styles = StyleSheet.create({
  container: { gap: 10, width: "100%" },
  tooltip: {
    position: "absolute",
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.actionGreen,
  },
  tooltipText: { color: Palette.forest, fontSize: 12, fontWeight: "600", textAlign: "center" },
  readout: { flexDirection: "row", alignItems: "center", gap: 8 },
  readoutBox: {
    flex: 1,
    minHeight: 52,
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: Palette.paleGreen,
  },
  valueLine: { flexDirection: "row", alignItems: "baseline", gap: 12 },
  when: { flex: 1, color: Palette.forest, fontSize: 14 },
  value: {
    flexShrink: 0,
    maxWidth: "45%",
    color: Palette.forest,
    fontSize: 15,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  aside: { flex: 1, color: Palette.secondaryText, fontSize: 12, textAlign: "right" },
  hint: { color: Palette.secondaryText, fontSize: 12, textAlign: "center" },
  step: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
    backgroundColor: Palette.actionGreen,
  },
  stepDisabled: { backgroundColor: Palette.supportingBorder },
  pressed: { opacity: 0.6 },
  toggle: { alignSelf: "flex-start" },
  toggleText: { color: Palette.actionGreen, fontSize: 14, fontWeight: "600", lineHeight: 21 },
  row: { paddingVertical: 10 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Palette.supportingBorder },
});
