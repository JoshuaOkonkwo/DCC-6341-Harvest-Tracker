import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { Palette } from "@/constants/palette";
import { Button } from "./button";
import {
  chartGeometry,
  chartValue,
  formatChartValue,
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
};
const colors = [Palette.actionGreen, Palette.information, Palette.warningText];
export function TimeChart({
  series,
  from,
  to,
  timeZone,
  unit,
  mode,
  cumulative = false,
  label,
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
    ? `${displayValue(cumulative ? (currentSelection.point.cumulative ?? currentSelection.point.value) : currentSelection.point.value, currentSelection.point.cumulative !== undefined)} ${unit}`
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
      <Text style={styles.unit}>{unit}</Text>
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
                    strokeDasharray={index === 1 ? "6 4" : index === 2 ? "2 3" : undefined}
                  />
                ) : null}
                {s.points.map((p, i) =>
                  mode === "bars" ? (
                    <Rect
                      key={i}
                      testID={`bar-${s.id}-${i}`}
                      x={
                        p.x -
                        Math.max(
                          1,
                          Math.min(
                            22,
                            ((geometry.width - geometry.left - geometry.right) /
                              Math.max(1, s.points.length)) *
                              0.7,
                          ),
                        ) /
                          2
                      }
                      y={p.y}
                      width={Math.max(
                        1,
                        Math.min(
                          22,
                          ((geometry.width - geometry.left - geometry.right) /
                            Math.max(1, s.points.length)) *
                            0.7,
                        ),
                      )}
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
      {series.length > 1
        ? series.map((s, i) => (
            <Text key={s.id} style={{ color: colors[i % colors.length], fontSize: 12 }}>
              {i + 1}. {s.label} ({i === 0 ? "solid" : i === 1 ? "dashed" : "dotted"})
            </Text>
          ))
        : null}
      {currentSelection ? (
        <Text accessibilityLiveRegion="polite" style={styles.details}>
          {details(currentSelection.series, currentSelection.point)}
        </Text>
      ) : (
        <Text style={styles.hint}>Tap a point or bar, or browse the values below.</Text>
      )}
      {points.length ? (
        <View style={styles.browse}>
          <Button
            label="Previous value"
            variant="secondary"
            onPress={() =>
              setSelected(points[selectedIndex <= 0 ? points.length - 1 : selectedIndex - 1]!)
            }
          />
          <Button
            label="Next value"
            variant="secondary"
            onPress={() => setSelected(points[(selectedIndex + 1) % points.length]!)}
          />
        </View>
      ) : null}
      <Button
        label={table ? "Hide data table" : "Show data table"}
        variant="secondary"
        onPress={() => setTable((v) => !v)}
      />
      {table ? (
        <View accessibilityLabel={`${label} data table`} style={styles.table}>
          {points.map(({ series: s, point: p }, i) => (
            <Text key={`${s.id}-${i}`} style={styles.row}>
              {details(s, p)}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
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
        {formatChartValue(tick, 1)}
      </SvgText>
    </G>
  );
}
const styles = StyleSheet.create({
  container: { gap: 10, width: "100%" },
  unit: { color: Palette.secondaryText, fontSize: 12 },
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
  details: {
    color: Palette.forest,
    fontSize: 13,
    lineHeight: 20,
    backgroundColor: Palette.paleGreen,
    padding: 12,
    borderRadius: 12,
  },
  hint: { color: Palette.secondaryText, fontSize: 12 },
  browse: { gap: 8 },
  table: { gap: 8 },
  row: {
    color: Palette.forest,
    fontSize: 13,
    lineHeight: 20,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
    paddingVertical: 8,
  },
});
