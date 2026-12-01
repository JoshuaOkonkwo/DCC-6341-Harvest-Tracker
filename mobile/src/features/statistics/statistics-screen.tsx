import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateField } from "@/components/ui/date-field";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { PageHeader } from "@/components/ui/page-header";
import { Screen } from "@/components/ui/screen";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Sheet } from "@/components/ui/sheet";
import { SeriesSwatch, TimeChart } from "@/components/ui/time-chart";
import { compactChartValue } from "@/components/ui/time-chart-geometry";
import { Palette } from "@/constants/palette";
import {
  getStatistics,
  listStatisticsChoices,
  type StatisticsChart,
  type StatisticsFilters,
  type StatisticsOption,
} from "./api";
import { ChoicesSheet, optionDetail, optionName, StatisticsPicker } from "./choice-picker";
import { formatRange, periodFor, rangeError } from "./period";
import { useStatisticsResource } from "./use-statistics";

type Kind = "growth" | "harvests";
// The time ranges, short the way charts name them; screen readers hear the label.
const ranges = [
  { value: "7", short: "1W", label: "Last 7 days" },
  { value: "30", short: "1M", label: "Last 30 days" },
  { value: "90", short: "3M", label: "Last 90 days" },
  { value: "366", short: "1Y", label: "Last year" },
];
export function StatisticsScreen() {
  const [kind, setKind] = useState<Kind>("harvests");
  const [garden, setGarden] = useState<StatisticsOption[]>([]);
  const [chosenCrop, setCrop] = useState<StatisticsOption[]>([]);
  const [plantings, setPlantings] = useState<Record<Kind, StatisticsOption[]>>({
    growth: [],
    harvests: [],
  });
  const [units, setUnits] = useState<Partial<Record<Kind, string>>>({});
  const [metric, setMetric] = useState<string>();
  const [mode, setMode] = useState<"cumulative" | "bars">("cumulative");
  const [period, setPeriod] = useState(() => ({ ...periodFor(30), preset: "30" }));
  const [custom, setCustom] = useState(false);
  // Whether the popup with the Garden, Crop, and Planting choices is open.
  const [choosing, setChoosing] = useState(false);
  const [draft, setDraft] = useState(period);
  const [dateError, setDateError] = useState<string | null>(null);
  // Home's yield card opens this tab on a range of days, such as this week, with `at` making each
  // tap a new request. A valid range shows the harvests over exactly those days.
  const params = useLocalSearchParams<{ from?: string; to?: string; at?: string }>();
  const requested = params.from && params.to ? `${params.from}/${params.to}/${params.at}` : null;
  const [shown, setShown] = useState<string | null>(null);
  if (requested !== null && requested !== shown) {
    setShown(requested);
    if (!rangeError(params.from!, params.to!)) {
      const range = { from: params.from!, to: params.to!, preset: "custom" };
      setKind("harvests");
      setPeriod(range);
      setDraft(range);
      setDateError(null);
    }
  }
  const gardenId = garden[0]?.id;
  const gardensLoad = useCallback(
    (signal: AbortSignal) => listStatisticsChoices("gardens", { limit: 1 }, signal),
    [],
  );
  const gardens = useStatisticsResource("gardens", gardensLoad);
  const cropsLoad = useCallback(
    (signal: AbortSignal) => listStatisticsChoices("crops", { gardenId, limit: 1 }, signal),
    [gardenId],
  );
  const crops = useStatisticsResource(
    `default-crop:${gardenId ?? "all"}`,
    cropsLoad,
    kind === "growth" && !chosenCrop.length,
  );
  const crop = useMemo(
    () =>
      chosenCrop.length
        ? chosenCrop
        : kind === "growth" && crops.data?.items[0]
          ? [crops.data.items[0]]
          : [],
    [chosenCrop, kind, crops.data],
  );
  const cropKey = crop[0]?.id;
  const plantingLoad = useCallback(
    (signal: AbortSignal) =>
      listStatisticsChoices(
        "plantings",
        {
          gardenId,
          crop: cropKey,
          limit: 1,
        },
        signal,
      ),
    [gardenId, cropKey],
  );
  const defaults = useStatisticsResource(
    `default-planting:${gardenId ?? "all"}:${cropKey ?? "all"}`,
    plantingLoad,
    !!gardens.data?.items.length && (kind !== "growth" || !!cropKey) && !plantings[kind].length,
  );
  const selected = useMemo(
    () =>
      plantings[kind].length
        ? plantings[kind]
        : defaults.data?.items[0]
          ? [defaults.data.items[0]]
          : [],
    [plantings, kind, defaults.data],
  );
  const selectedIds = selected.map((p) => p.id).join(",") || undefined;
  const comparisonPlantingId = kind === "harvests" ? selected[0]?.id : undefined;
  const filters: StatisticsFilters = useMemo(
    () => ({
      from: period.from,
      to: period.to,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      gardenId,
      crop: cropKey,
      plantingIds: selectedIds,
      unit: units[kind],
      metric: kind === "growth" ? metric : undefined,
    }),
    [period.from, period.to, gardenId, cropKey, selectedIds, units, kind, metric],
  );
  const fetchChart = useCallback(
    (signal: AbortSignal) => getStatistics(kind, filters, signal),
    [kind, filters],
  );
  const chart = useStatisticsResource(
    `${kind}:${JSON.stringify(filters)}`,
    fetchChart,
    !!gardens.data?.items.length && selected.length > 0,
  );
  function resetScope() {
    setPlantings({ growth: [], harvests: [] });
    setUnits({});
    setMetric(undefined);
  }
  const header = <PageHeader title="Statistics" />;
  // Pulling the page down refreshes everything on it.
  const pullable = [gardens, crops, defaults, chart].map((resource) => ({
    refresh: resource.pull,
    refreshing: resource.refreshing,
  }));
  if (!gardens.data)
    return (
      <Screen header={header}>
        {gardens.error ? (
          <LoadFailed message={gardens.error} onRetry={gardens.refresh} />
        ) : (
          <LoadingNote label="Loading your gardens..." />
        )}
      </Screen>
    );
  if (!gardens.data.items.length)
    return (
      <Screen header={header} refresh={pullable}>
        <Card>
          <Text style={styles.title}>No gardens yet</Text>
          <Text style={styles.copy}>
            Create a garden, or join an organization, to chart growth and harvests.
          </Text>
          <Button label="Create a garden" onPress={() => router.push("/gardens/new")} />
          <Button
            label="Harvest reports"
            variant="secondary"
            onPress={() => router.push("/harvest-reports")}
          />
        </Card>
      </Screen>
    );
  const cropMissing = kind === "growth" && !cropKey;
  const plantingMissing =
    kind === "growth"
      ? !!cropKey && !selected.length
      : !selected.length && !defaults.data?.items.length;
  const missing = cropMissing || plantingMissing;
  // What is charted, in a line: one planting for harvests; for growth, the crop and how many of its
  // plantings.
  const scopeName =
    kind === "harvests" ? selected[0] && optionName(selected[0]) : crop[0] && optionName(crop[0]);
  const plantingCount = `${selected.length} planting${selected.length === 1 ? "" : "s"}`;
  const scopeDetail =
    kind === "harvests"
      ? selected[0] && optionDetail(selected[0])
      : selected.length
        ? `${garden[0]?.label ?? "All gardens"}, ${plantingCount}`
        : garden[0]?.label;
  const reportsButton = (
    <Button
      label="Harvest reports"
      variant="secondary"
      onPress={() =>
        router.push({
          pathname: "/harvest-reports",
          params: gardenId ? { gardenId, gardenName: garden[0].label } : {},
        })
      }
    />
  );
  // The white band under the page's choices: the chart and everything about it.
  const band = missing ? undefined : (
    <>
      {chart.error ? <LoadFailed message={chart.error} onRetry={chart.refresh} /> : null}
      {!chart.data && chart.loading ? <LoadingNote label="Loading chart..." /> : null}
      {chart.data ? (
        <ChartView
          key={`${kind}:${JSON.stringify(filters)}:${chart.data.metric}:${chart.data.unit}`}
          chart={chart.data}
          planting={kind === "harvests" ? selected[0] : undefined}
          mode={mode}
          onMode={setMode}
          onMetric={(value) => {
            setMetric(value);
            setUnits((current) => ({ ...current, growth: undefined }));
          }}
          onUnit={(value) => setUnits((current) => ({ ...current, [kind]: value }))}
          range={
            <RangeRow
              value={period.preset}
              onPick={(value) => setPeriod({ ...periodFor(Number(value)), preset: value })}
              onCustom={() => {
                setDraft(period);
                setDateError(null);
                setCustom(true);
              }}
            />
          }
        />
      ) : null}
      {reportsButton}
    </>
  );
  return (
    <Screen header={header} refresh={pullable} band={band}>
      <SegmentedControl
        label="Chart"
        options={[
          { value: "harvests", label: "Harvests" },
          { value: "growth", label: "Growth" },
        ]}
        value={kind}
        onChange={setKind}
      />
      <View style={styles.scope}>
        <View style={styles.scopeText}>
          {scopeName ? <Text style={styles.scopeName}>{scopeName}</Text> : null}
          {scopeDetail ? <Text style={styles.copy}>{scopeDetail}</Text> : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change what's charted"
          hitSlop={8}
          onPress={() => setChoosing(true)}
          style={({ pressed }) => [styles.change, pressed && styles.pressed]}
        >
          <Text style={styles.linkText}>Change</Text>
        </Pressable>
      </View>
      {comparisonPlantingId ? (
        <Button
          label="Compare yield"
          variant="secondary"
          onPress={() => router.push(`/plantings/${comparisonPlantingId}/harvests/compare`)}
        />
      ) : null}
      {choosing ? (
        <ChoicesSheet
          title="What's charted"
          onClose={() => setChoosing(false)}
          choices={[
            {
              label: "Garden",
              kind: "gardens",
              value: garden,
              allowAll: true,
              onChange: (values) => {
                setGarden(values);
                setCrop([]);
                resetScope();
              },
            },
            {
              label: "Crop",
              kind: "crops",
              gardenId,
              value: crop,
              allowAll: kind === "harvests",
              onChange: (values) => {
                setCrop(values);
                resetScope();
              },
            },
            {
              label: kind === "harvests" ? "Planting" : "Plantings",
              kind: "plantings",
              gardenId,
              crop: cropKey,
              value: selected,
              multiple: kind === "growth",
              onChange: (values) => {
                setPlantings((current) => ({ ...current, [kind]: values }));
                setUnits((current) => ({ ...current, [kind]: undefined }));
                if (kind === "growth") setMetric(undefined);
              },
            },
          ]}
        />
      ) : null}
      {missing ? (
        <Card>
          {(cropMissing ? crops : defaults).error ? (
            <LoadFailed
              message={(cropMissing ? crops : defaults).error!}
              onRetry={(cropMissing ? crops : defaults).refresh}
            />
          ) : (cropMissing ? crops : defaults).loading ? (
            <LoadingNote label="Finding your plantings..." />
          ) : (
            <>
              <Text style={styles.title}>No plantings yet</Text>
              <Text style={styles.copy}>Add a planting to record growth and harvests.</Text>
              <Button
                label={gardenId ? "Open garden" : "Open gardens"}
                onPress={() => router.push(gardenId ? `/gardens/${gardenId}` : "/gardens")}
              />
            </>
          )}
        </Card>
      ) : null}
      {custom ? (
        <Sheet visible onClose={() => setCustom(false)}>
          <Text style={styles.title}>Choose dates</Text>
          <DateField
            label="From"
            value={draft.from}
            onChangeText={(from) => setDraft((current) => ({ ...current, from }))}
          />
          <DateField
            label="To"
            value={draft.to}
            onChangeText={(to) => setDraft((current) => ({ ...current, to }))}
            error={dateError ?? undefined}
          />
          <Text style={styles.copy}>Up to 366 days, including both dates.</Text>
          <Button
            label="Apply dates"
            onPress={() => {
              const error = rangeError(draft.from, draft.to);
              setDateError(error);
              if (!error) {
                setPeriod({ ...draft, preset: "custom" });
                setCustom(false);
              }
            }}
          />
          <Button label="Cancel" variant="secondary" onPress={() => setCustom(false)} />
        </Sheet>
      ) : null}
      {missing ? reportsButton : null}
    </Screen>
  );
}
// The time range as a row of short text buttons, the chosen one filled, as stock and fitness charts
// do; the calendar at its end opens a custom range. Read as a radio group.
function RangeRow({
  value,
  onPick,
  onCustom,
}: {
  value: string;
  onPick: (value: string) => void;
  onCustom: () => void;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Time range" style={styles.ranges}>
      {ranges.map((range) => {
        const chosen = range.value === value;
        return (
          <Pressable
            key={range.value}
            accessibilityRole="radio"
            accessibilityLabel={range.label}
            accessibilityState={{ checked: chosen }}
            onPress={() => onPick(range.value)}
            style={({ pressed }) => [
              styles.range,
              chosen && styles.rangeChosen,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.rangeText, chosen && styles.rangeTextChosen]}>{range.short}</Text>
          </Pressable>
        );
      })}
      <Pressable
        accessibilityRole="radio"
        accessibilityLabel="Choose dates"
        accessibilityState={{ checked: value === "custom" }}
        onPress={onCustom}
        style={({ pressed }) => [
          styles.range,
          value === "custom" && styles.rangeChosen,
          pressed && styles.pressed,
        ]}
      >
        <Ionicons
          name="calendar-outline"
          size={18}
          color={value === "custom" ? Palette.white : Palette.forest}
        />
      </Pressable>
    </View>
  );
}
// The chart and everything about it, on the page's white band. Its title is also its menu: the
// chart type for harvests, the measurement for growth. Then the figures (the total and how many
// harvests, with the unit at the row's end), the time range, the chart, and each
// planting's figures, set off by thin lines rather than boxed.
function ChartView({
  chart,
  mode,
  onMode,
  onMetric,
  onUnit,
  planting,
  range,
}: {
  chart: StatisticsChart;
  // The one planting a harvest chart is about.
  planting?: StatisticsOption;
  mode: "cumulative" | "bars";
  onMode: (mode: "cumulative" | "bars") => void;
  onMetric: (metric: string) => void;
  onUnit: (unit: string) => void;
  // The time range control, shown right above the chart.
  range: ReactNode;
}) {
  const growth = chart.kind === "growth";
  const modes = [
    { id: "cumulative", label: "Running total" },
    { id: "bars", label: `Per ${chart.bucket}` },
  ];
  // Measurement names are kept as they were typed, often in lower case ("height"), so each is shown
  // starting with a capital.
  const metrics = chart.metrics.map((m) => ({ ...m, label: capitalized(m.label) }));
  const metricLabel = metrics.find((m) => m.id === chart.metric)?.label;
  const title = growth
    ? (metricLabel ?? "Growth")
    : (modes.find((m) => m.id === mode)?.label ?? "Running total");
  const hasPoints = growth ? chart.series.some((s) => s.points.length) : chart.recordCount > 0;
  const selected = chart.filters.plantingIds?.split(",") ?? [];
  const dates = formatRange(chart.filters.from, chart.filters.to);
  const heading = growth ? (
    chart.metrics.length ? (
      <StatisticsPicker
        appearance="title"
        label="Measurement"
        text={title}
        options={metrics}
        value={metrics.filter((m) => m.id === chart.metric)}
        onChange={(values) => {
          if (values[0]) onMetric(values[0].id);
        }}
      />
    ) : null
  ) : hasPoints ? (
    <StatisticsPicker
      appearance="title"
      label="Chart"
      options={modes}
      value={modes.filter((m) => m.id === mode)}
      onChange={(values) => {
        if (values[0]) onMode(values[0].id as "cumulative" | "bars");
      }}
    />
  ) : null;
  const unit = chart.units.length ? (
    <StatisticsPicker
      appearance="value"
      label="Unit"
      options={chart.units.map((u) => ({ id: u, label: u }))}
      value={chart.unit ? [{ id: chart.unit, label: chart.unit }] : []}
      onChange={(values) => {
        if (values[0]) onUnit(values[0].id);
      }}
    />
  ) : null;
  if (!hasPoints || !chart.unit)
    return (
      <>
        {heading}
        <Text style={styles.copy}>{dates}</Text>
        {range}
        <View style={styles.empty}>
          <Text style={styles.title}>
            {growth ? "No measurements in this range" : "No harvest weights in this range"}
          </Text>
          <Text style={styles.copy}>
            {growth
              ? "Try another time range, measurement, or unit, or record your first measurement."
              : "Try another time range, or record a harvest in g, kg, oz, or lb."}
          </Text>
          {selected.length === 1 && canRecord(chart, selected[0]!) ? (
            <Button
              label={growth ? "Record an observation" : "Record a harvest"}
              onPress={() =>
                router.push(
                  growth
                    ? `/plantings/${selected[0]}/observations/new`
                    : `/plantings/${selected[0]}/harvests/new`,
                )
              }
            />
          ) : null}
        </View>
        <Excluded chart={chart} />
      </>
    );
  return (
    <>
      <View style={styles.top}>
        {heading}
        <View style={styles.figures}>
          {growth ? (
            <Text style={[styles.copy, styles.grow]}>{dates}</Text>
          ) : (
            <>
              <Figure
                value={`${compactChartValue(chart.total)} ${chart.unit}`}
                caption="harvested"
              />
              <Figure
                value={compactChartValue(chart.recordCount, 0)}
                caption={chart.recordCount === 1 ? "harvest" : "harvests"}
              />
              <View style={styles.grow} />
            </>
          )}
          {unit}
        </View>
        {growth ? null : <Text style={styles.copy}>{dates}</Text>}
      </View>
      {range}
      <TimeChart
        series={chart.series}
        from={chart.filters.from}
        to={chart.filters.to}
        timeZone={chart.filters.timeZone}
        unit={chart.unit}
        mode={growth || mode === "cumulative" ? "line" : "bars"}
        cumulative={!growth && mode === "cumulative"}
        legend={!growth}
        label={`${planting ? `${optionName(planting)}: ` : ""}${title} in ${chart.unit}`}
      />
      <Excluded chart={chart} />
      {growth
        ? chart.series.map((s, index) => (
            <View key={s.id} style={[styles.section, styles.series]}>
              <View style={styles.seriesHeading}>
                <SeriesSwatch index={index} />
                <Text style={styles.seriesName}>{s.label}</Text>
                <Text numberOfLines={1} style={styles.seriesValue}>
                  {s.latest === null
                    ? "None yet"
                    : `${compactChartValue(s.latest, 3)} ${chart.unit}`}
                </Text>
              </View>
              <Text style={styles.copy}>
                {s.change === null
                  ? "Record another measurement to see a trend."
                  : `Change in this period: ${compactChartValue(s.change, 3)} ${chart.unit}`}
              </Text>
              <PlantingLinks plantingId={s.id} name={s.label} chart={chart} />
            </View>
          ))
        : null}
      {!growth && selected.length === 1 ? (
        <View style={styles.section}>
          <PlantingLinks
            plantingId={selected[0]!}
            name={planting ? optionName(planting) : undefined}
            chart={chart}
          />
        </View>
      ) : null}
    </>
  );
}
function capitalized(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
// A headline figure: the number large, what it counts small under it. A huge number shrinks to
// fit its line rather than wrapping.
function Figure({ value, caption }: { value: string; caption: string }) {
  return (
    <View style={styles.figure}>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.5}
        style={styles.figureValue}
      >
        {value}
      </Text>
      <Text style={styles.figureCaption}>{caption}</Text>
    </View>
  );
}
// Says how many records the chart leaves out because their unit can't go on it.
function Excluded({ chart }: { chart: StatisticsChart }) {
  if (chart.excludedCount <= 0) return null;
  return (
    <Text style={styles.warning}>
      {chart.excludedCount}{" "}
      {chart.kind === "growth"
        ? "measurements use other units"
        : "harvests were recorded without a supported weight unit"}{" "}
      and are not included in this chart.
    </Text>
  );
}
// Whether the caller may record this chart's kind of record on a planting. The server says, per
// planting asked for, because Statistics include organization gardens they can only view.
function canRecord(chart: StatisticsChart, plantingId: string) {
  const rights = chart.plantings.find((p) => p.id === plantingId);
  return chart.kind === "growth" ? !!rights?.canAddObservation : !!rights?.canAddHarvest;
}

// Quiet shortcuts under a planting's figures: open it, and record the next harvest or observation
// where the caller may. Small text links, because the chart is what the page is for.
function PlantingLinks({
  plantingId,
  name,
  chart,
}: {
  plantingId: string;
  name?: string;
  chart: StatisticsChart;
}) {
  const growth = chart.kind === "growth";
  return (
    <View style={styles.links}>
      <TextLink
        label="Open planting"
        accessibilityLabel={name ? `Open ${name}` : undefined}
        onPress={() => router.push(`/plantings/${plantingId}`)}
      />
      {canRecord(chart, plantingId) ? (
        <TextLink
          label={growth ? "Add an observation" : "Record a harvest"}
          accessibilityLabel={
            name ? `${growth ? "Add an observation to" : "Record a harvest of"} ${name}` : undefined
          }
          onPress={() =>
            router.push(
              growth
                ? `/plantings/${plantingId}/observations/new`
                : `/plantings/${plantingId}/harvests/new`,
            )
          }
        />
      ) : null}
    </View>
  );
}

function TextLink({
  label,
  accessibilityLabel,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={({ pressed }) => [styles.link, pressed && styles.linkPressed]}
    >
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  links: { flexDirection: "row", flexWrap: "wrap", columnGap: 20 },
  link: { minHeight: 44, justifyContent: "center" },
  linkPressed: { opacity: 0.6 },
  linkText: { color: Palette.actionGreen, fontSize: 14, fontWeight: "600" },
  pressed: { opacity: 0.6 },
  title: { fontSize: 18, fontWeight: "700", color: Palette.forest },
  copy: { fontSize: 13, lineHeight: 20, color: Palette.secondaryText },
  // What is charted, with Change at its end.
  scope: { flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 4 },
  scopeText: { flex: 1, gap: 2 },
  scopeName: { fontSize: 22, fontWeight: "700", color: Palette.forest },
  change: { minHeight: 44, justifyContent: "center" },
  top: { gap: 8 },
  figures: { flexDirection: "row", alignItems: "flex-end", gap: 40 },
  figure: { flexShrink: 1 },
  figureValue: {
    fontSize: 30,
    fontWeight: "600",
    color: Palette.forest,
    fontVariant: ["tabular-nums"],
  },
  figureCaption: { fontSize: 13, color: Palette.secondaryText },
  grow: { flexGrow: 1, flexShrink: 1 },
  ranges: { flexDirection: "row", justifyContent: "space-between", gap: 4 },
  range: {
    minWidth: 52,
    minHeight: 36,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
  },
  rangeChosen: { backgroundColor: Palette.actionGreen },
  rangeText: { color: Palette.forest, fontSize: 14, fontWeight: "600" },
  rangeTextChosen: { color: Palette.white },
  empty: { gap: 8, paddingVertical: 8 },
  // A part of the band below the chart, set off by a thin line above it.
  section: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.supportingBorder,
    paddingTop: 12,
  },
  series: { gap: 4 },
  seriesHeading: { flexDirection: "row", alignItems: "center", gap: 10 },
  seriesName: { flex: 1, fontSize: 15, fontWeight: "600", color: Palette.forest },
  seriesValue: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: "600",
    color: Palette.forest,
    fontVariant: ["tabular-nums"],
  },
  warning: { color: Palette.warningText, fontSize: 12, lineHeight: 18 },
});
