import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { Palette } from "@/constants/palette";
import { Button } from "./button";
import {
  chartGeometry,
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
  const details = (s: ChartSeries, p: ChartPoint) =>
    `${s.label}: ${p.observedAt ? new Date(p.observedAt).toLocaleString(undefined, { timeZone }) : p.date === p.endDate ? p.date : `${p.date} to ${p.endDate}`}. ${exact(p.value)} ${unit}${p.cumulative !== undefined ? `. Total ${exact(p.cumulative)} ${unit}` : ""}. ${p.count} record${p.count === 1 ? "" : "s"}.`;
  const points = series.flatMap((s) => s.points.map((p) => ({ series: s, point: p })));
  const selectedIndex = selected
    ? points.findIndex(
        (p) =>
          p.series.id === selected.series.id &&
          p.point.date === selected.point.date &&
          p.point.observedAt === selected.point.observedAt,
      )
    : -1;
  const currentSelection = selectedIndex >= 0 ? points[selectedIndex] : undefined;
  const ticks = Array.from({ length: 4 }, (_, i) => (geometry.scale * i) / 3);
  return (
    <View
      style={styles.container}
      onLayout={(e) => setWidth(Math.max(240, e.nativeEvent.layout.width))}
    >
      <Text style={styles.unit}>{unit}</Text>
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
                ) : (
                  <Circle
                    key={i}
                    cx={p.x}
                    cy={p.y}
                    r={s.points.length === 1 ? 5 : 3.5}
                    fill={color}
                    stroke={Palette.white}
                    strokeWidth={1.5}
                    onPress={() => setSelected({ series: series[index]!, point: p.point })}
                  />
                ),
              )}
            </G>
          );
        })}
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
        {formatChartValue(tick)}
      </SvgText>
    </G>
  );
}
const styles = StyleSheet.create({
  container: { gap: 10, width: "100%" },
  unit: { color: Palette.secondaryText, fontSize: 12 },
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
