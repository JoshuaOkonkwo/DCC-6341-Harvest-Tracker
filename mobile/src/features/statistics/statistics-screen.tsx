import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateField } from "@/components/ui/date-field";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { OptionPicker } from "@/components/ui/option-picker";
import { LinkGroup } from "@/components/ui/link-row";
import { PageHeader } from "@/components/ui/page-header";
import { Screen } from "@/components/ui/screen";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Sheet } from "@/components/ui/sheet";
import { TimeChart } from "@/components/ui/time-chart";
import { formatChartValue } from "@/components/ui/time-chart-geometry";
import { Palette } from "@/constants/palette";
import {
  getStatistics,
  listStatisticsChoices,
  type StatisticsChart,
  type StatisticsFilters,
  type StatisticsOption,
} from "./api";
import { optionDetail, optionName, StatisticsPicker } from "./choice-picker";
import { formatRange, periodFor, rangeError } from "./period";
import { useStatisticsResource } from "./use-statistics";

type Kind = "growth" | "harvests";
const ranges = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "366", label: "1 year" },
  { value: "custom", label: "Custom" },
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
        </Card>
      </Screen>
    );
  const cropMissing = kind === "growth" && !cropKey;
  const plantingMissing =
    kind === "growth"
      ? !!cropKey && !selected.length
      : !selected.length && !defaults.data?.items.length;
  return (
    <Screen header={header} refresh={pullable}>
      <SegmentedControl
        label="Chart"
        options={[
          { value: "harvests", label: "Harvests" },
          { value: "growth", label: "Growth" },
        ]}
        value={kind}
        onChange={setKind}
      />
      {/* What is charted: one row each, the way a settings list reads. */}
      <LinkGroup>
        <StatisticsPicker
          label="Garden"
          kind="gardens"
          value={garden}
          allowAll
          onChange={(values) => {
            setGarden(values);
            setCrop([]);
            resetScope();
          }}
        />
        <StatisticsPicker
          label="Crop"
          kind="crops"
          gardenId={gardenId}
          value={crop}
          allowAll={kind === "harvests"}
          onChange={(values) => {
            setCrop(values);
            resetScope();
          }}
        />
        <StatisticsPicker
          label={kind === "harvests" ? "Planting" : "Plantings"}
          kind="plantings"
          gardenId={gardenId}
          crop={cropKey}
          value={selected}
          multiple={kind === "growth"}
          onChange={(values) => {
            setPlantings((current) => ({ ...current, [kind]: values }));
            setUnits((current) => ({ ...current, [kind]: undefined }));
            if (kind === "growth") setMetric(undefined);
          }}
        />
      </LinkGroup>
      <OptionPicker
        label="Time range"
        options={ranges}
        value={period.preset}
        onChange={(value) => {
          if (value === "custom") {
            setDraft(period);
            setDateError(null);
            setCustom(true);
          } else setPeriod({ ...periodFor(Number(value)), preset: value });
        }}
      />
      <Text style={styles.period}>{formatRange(period.from, period.to)}</Text>
      {custom ? (
        <Sheet visible onClose={() => setCustom(false)}>
          <Text style={styles.title}>Custom date range</Text>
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
      {cropMissing || plantingMissing ? (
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
      ) : (
        <>
          {chart.error ? <LoadFailed message={chart.error} onRetry={chart.refresh} /> : null}
          {!chart.data && chart.loading ? <LoadingNote label="Loading chart..." /> : null}
          {chart.data ? (
            <ChartCard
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
            />
          ) : null}
        </>
      )}
    </Screen>
  );
}
function ChartCard({
  chart,
  mode,
  onMode,
  onMetric,
  onUnit,
  planting,
}: {
  chart: StatisticsChart;
  // The one planting a harvest chart is about, named above the chart.
  planting?: StatisticsOption;
  mode: "cumulative" | "bars";
  onMode: (mode: "cumulative" | "bars") => void;
  onMetric: (metric: string) => void;
  onUnit: (unit: string) => void;
}) {
  const growth = chart.kind === "growth";
  const title = growth
    ? "Growth over time"
    : mode === "cumulative"
      ? "Cumulative yield"
      : `Harvested per ${chart.bucket}`;
  const hasPoints = growth ? chart.series.some((s) => s.points.length) : chart.recordCount > 0;
  const selected = chart.filters.plantingIds?.split(",") ?? [];
  return (
    <>
      <Card style={styles.chart}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {planting ? (
          <View>
            <Text style={styles.plantingName}>{optionName(planting)}</Text>
            <Text style={styles.copy}>{optionDetail(planting)}</Text>
          </View>
        ) : null}
        {!growth ? (
          <SegmentedControl
            label="Chart type"
            options={[
              { value: "cumulative", label: "Running total" },
              { value: "bars", label: `Per ${chart.bucket}` },
            ]}
            value={mode}
            onChange={onMode}
          />
        ) : null}
        <View style={styles.settings}>
          {growth && chart.metrics.length ? (
            <StatisticsPicker
              appearance="chip"
              label="Measurement"
              options={chart.metrics}
              value={chart.metrics.filter((m) => m.id === chart.metric)}
              onChange={(values) => {
                if (values[0]) onMetric(values[0].id);
              }}
            />
          ) : null}
          {chart.units.length ? (
            <StatisticsPicker
              appearance="chip"
              label="Unit"
              options={chart.units.map((unit) => ({ id: unit, label: unit }))}
              value={chart.unit ? [{ id: chart.unit, label: chart.unit }] : []}
              onChange={(values) => {
                if (values[0]) onUnit(values[0].id);
              }}
            />
          ) : null}
        </View>
        {hasPoints && chart.unit ? (
          <>
            <TimeChart
              series={chart.series}
              from={chart.filters.from}
              to={chart.filters.to}
              timeZone={chart.filters.timeZone}
              unit={chart.unit}
              mode={growth || mode === "cumulative" ? "line" : "bars"}
              cumulative={!growth && mode === "cumulative"}
              label={`${planting ? `${optionName(planting)}: ` : ""}${title}${chart.metric ? ` - ${chart.metric}` : ""} in ${chart.unit}`}
            />
            {growth ? (
              chart.series.map((s) => (
                <View key={s.id} style={styles.summary}>
                  <Text style={styles.summaryLabel}>{s.label}</Text>
                  <Text style={styles.summaryValue}>
                    {s.latest === null
                      ? "No measurements"
                      : `${formatChartValue(s.latest)} ${chart.unit}`}
                  </Text>
                  <Text style={styles.copy}>
                    {s.change === null
                      ? "Record another measurement to see a trend."
                      : `Change in this period: ${formatChartValue(s.change)} ${chart.unit}`}
                  </Text>
                  <PlantingLinks plantingId={s.id} name={s.label} chart={chart} />
                </View>
              ))
            ) : (
              <View style={styles.summary}>
                <Text style={styles.summaryLabel}>Total harvested in this period</Text>
                <Text style={styles.summaryValue}>
                  {formatChartValue(chart.total)} {chart.unit}
                </Text>
                <Text style={styles.copy}>{chart.recordCount} harvest records</Text>
                {selected.length === 1 ? (
                  <PlantingLinks
                    plantingId={selected[0]!}
                    name={planting ? optionName(planting) : undefined}
                    chart={chart}
                  />
                ) : null}
              </View>
            )}
          </>
        ) : (
          <View style={styles.summary}>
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
        )}
        {chart.excludedCount > 0 ? (
          <Text style={styles.warning}>
            {chart.excludedCount}{" "}
            {growth
              ? "measurements use other units"
              : "harvests were recorded without a supported weight unit"}{" "}
            and are not included in this chart.
          </Text>
        ) : null}
      </Card>
    </>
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
  title: { fontSize: 18, fontWeight: "700", color: Palette.forest },
  plantingName: { fontSize: 15, fontWeight: "600", color: Palette.forest },
  settings: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  copy: { fontSize: 13, lineHeight: 20, color: Palette.secondaryText },
  period: { fontSize: 12, color: Palette.secondaryText },
  chart: { borderRadius: 24, padding: 18, gap: 14 },
  summary: { padding: 14, borderRadius: 16, backgroundColor: Palette.paleGreen, gap: 6 },
  summaryLabel: { color: Palette.forest, fontSize: 13, fontWeight: "600" },
  summaryValue: { color: Palette.forest, fontSize: 24, fontWeight: "600" },
  warning: { color: Palette.warningText, fontSize: 12, lineHeight: 18 },
});
