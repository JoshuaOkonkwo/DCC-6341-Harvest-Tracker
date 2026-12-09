import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";
import { formatPlantedOn, plantingTitle } from "@/features/plantings/format";
import { AmountUnitInput } from "@/features/plantings/unit-field";
import { useAction } from "@/hooks/use-action";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useResource } from "@/hooks/use-resource";
import { errorMessage } from "@/lib/api";

import type {
  HistoricalYieldChoice,
  YieldAmount,
  YieldBaseline,
  YieldComparison,
} from "../../../../shared/yield-comparison";
import { MAX_AMOUNT, MAX_QUANTITY_LENGTH } from "./harvest-form";
import { compareYield, getCurrentYield, listPreviousYields } from "./yield-comparison-api";

type ComparisonResponse =
  { request: string; result: YieldComparison } | { request: string; error: string };

function ExcludedHarvests({ count }: { count: number }) {
  if (!count) return null;
  return (
    <Text style={styles.note}>
      {count === 1
        ? "1 harvest uses an incompatible unit."
        : `${count} harvests use incompatible units.`}
    </Text>
  );
}

function YieldValue({ title, amount, unit }: { title: string; amount: YieldAmount; unit: string }) {
  if (amount.quantity === null) return null;
  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={styles.label}>
        {title}
      </Text>
      <Text style={styles.amount}>{`${formatYieldAmount(amount.quantity)} ${unit}`}</Text>
      <ExcludedHarvests count={amount.excludedCount} />
    </View>
  );
}

function HistoricalChoices({
  plantingId,
  selected,
  onSelect,
}: {
  plantingId: string;
  selected: string | undefined;
  onSelect: (choice: HistoricalYieldChoice) => void;
}) {
  const loadPage = useCallback(
    (cursor?: string) => listPreviousYields(plantingId, cursor),
    [plantingId],
  );
  const history = usePagedResource(loadPage);
  return (
    <View style={styles.group}>
      {history.error ? (
        <LoadFailed message={history.error.message} onRetry={history.reload} />
      ) : null}
      {!history.items && !history.error ? <LoadingNote label="Loading previous yields…" /> : null}
      {history.items?.length === 0 ? (
        <Text style={styles.note}>No earlier plantings have harvests for this crop.</Text>
      ) : null}
      {history.items?.map((choice) => (
        <ChoiceRow
          key={choice.id}
          name={plantingTitle(choice)}
          details={[
            `Planted ${formatPlantedOn(choice.plantedAt)}`,
            `${choice.bedName}, ${choice.gardenName}`,
          ]}
          selected={selected === choice.id}
          onPress={() => onSelect(choice)}
        />
      ))}
      {history.moreError ? <ErrorNote message={history.moreError} /> : null}
      {history.hasMore ? (
        <Button
          label="Show more previous plantings"
          variant="secondary"
          loading={history.loadingMore}
          onPress={history.showMore}
        />
      ) : null}
    </View>
  );
}

// The API sends exact decimal strings. Round hundredths before adding a sign, so amounts above
// Number.MAX_SAFE_INTEGER keep every whole digit and small negative differences display as zero.
function formatYieldAmount(value: string, signed = false) {
  const negative = value.startsWith("-");
  const [whole, fraction = ""] = (negative ? value.slice(1) : value).split(".");
  const hundredths = BigInt(whole + fraction.padEnd(2, "0").slice(0, 2));
  const rounded = (fraction[2] ?? "0") >= "5" ? hundredths + 1n : hundredths;
  if (rounded === 0n) return "0";
  const sign = negative ? "-" : signed ? "+" : "";
  const decimal = (rounded % 100n).toString().padStart(2, "0").replace(/0+$/, "");
  return decimal ? `${sign}${rounded / 100n}.${decimal}` : `${sign}${rounded / 100n}`;
}

function comparisonKey(plantingId: string, unit: string, baseline: YieldBaseline) {
  return JSON.stringify([plantingId, unit, baseline]);
}

export function YieldComparisonScreen({ plantingId }: { plantingId: string }) {
  const [selectedUnit, setSelectedUnit] = useState<string>();
  const [mode, setMode] = useState<YieldBaseline["kind"]>("manual");
  const [quantity, setQuantity] = useState("");
  const [enteredUnit, setEnteredUnit] = useState("");
  const [historicId, setHistoricId] = useState<string>();
  const [fieldError, setFieldError] = useState<string>();
  const [comparison, setComparison] = useState<ComparisonResponse>();
  const action = useAction();

  const load = useCallback(
    () => getCurrentYield(plantingId, selectedUnit),
    [plantingId, selectedUnit],
  );
  const current = useResource(load);
  const unit = current.data?.unit;
  const baselineUnits = current.data?.baselineUnits ?? [];
  const manualUnit = baselineUnits.includes(enteredUnit) ? enteredUnit : unit;
  const baseline: YieldBaseline | undefined =
    mode === "manual" && manualUnit
      ? { kind: "manual", quantity: quantity.trim(), unit: manualUnit }
      : mode === "historical" && historicId
        ? { kind: "historical", plantingId: historicId }
        : undefined;
  const request = unit && baseline ? comparisonKey(plantingId, unit, baseline) : undefined;
  const shown = !current.loading && comparison?.request === request ? comparison : undefined;
  const currentAmount = shown && "result" in shown ? shown.result.current : current.data?.current;

  function updateMode(next: YieldBaseline["kind"]) {
    setMode(next);
    setFieldError(undefined);
    setComparison(undefined);
  }

  function submit() {
    if (current.loading || current.error || !unit || !request || !baseline) {
      if (mode === "historical" && !historicId) setFieldError("Select a previous planting.");
      return;
    }
    if (
      baseline.kind === "manual" &&
      (!/^\d+(\.\d+)?$/.test(baseline.quantity) ||
        Number(baseline.quantity) <= 0 ||
        baseline.quantity.length > MAX_QUANTITY_LENGTH)
    ) {
      setFieldError(`Enter a number greater than 0 with up to ${MAX_QUANTITY_LENGTH} characters.`);
      return;
    }
    if (baseline.kind === "manual" && Number(baseline.quantity) > MAX_AMOUNT) {
      setFieldError(`Enter an amount of ${MAX_AMOUNT.toLocaleString("en-US")} or less.`);
      return;
    }
    setFieldError(undefined);
    setComparison(undefined);
    void action.run(async () => {
      try {
        const result = await compareYield(plantingId, unit, baseline);
        setComparison({ request, result });
      } catch (error) {
        setComparison({ request, error: errorMessage(error) });
      }
    });
  }

  return (
    <Screen>
      <Card>
        {current.error ? (
          <LoadFailed message={current.error.message} onRetry={current.reload} />
        ) : null}
        {current.loading ? <LoadingNote label="Loading current yield…" /> : null}
        {current.data && !unit && !current.loading && !current.error ? (
          <Text style={styles.note}>Record a harvest to compare this planting’s yield.</Text>
        ) : null}
        {unit && current.data ? (
          <>
            {current.data.units.length > 1 ? (
              <View style={styles.group}>
                <Text style={styles.label}>Current yield unit</Text>
                <View style={styles.chips}>
                  {current.data.units.map((choice) => (
                    <Chip
                      key={choice}
                      label={choice}
                      role="radio"
                      selected={choice === (selectedUnit ?? unit)}
                      onPress={() => {
                        if (choice === (selectedUnit ?? unit)) return;
                        setSelectedUnit(choice);
                        setFieldError(undefined);
                        setComparison(undefined);
                      }}
                    />
                  ))}
                </View>
              </View>
            ) : null}
            {!current.loading && !current.error && currentAmount?.quantity ? (
              <YieldValue title="Current yield" amount={currentAmount} unit={unit} />
            ) : null}
          </>
        ) : null}
      </Card>

      {unit && current.data && manualUnit ? (
        <Card>
          <Text accessibilityRole="header" style={styles.label}>
            Baseline
          </Text>
          <View style={styles.chips}>
            <Chip
              label="Manual expectation"
              role="radio"
              selected={mode === "manual"}
              onPress={() => updateMode("manual")}
            />
            <Chip
              label="Previous yield"
              role="radio"
              selected={mode === "historical"}
              onPress={() => updateMode("historical")}
            />
          </View>
          {mode === "manual" ? (
            <View style={styles.group}>
              <Text style={styles.label}>Expected amount</Text>
              <AmountUnitInput
                label="Expected amount"
                quantity={quantity}
                onQuantityChange={(value) => {
                  setQuantity(value);
                  setFieldError(undefined);
                  setComparison(undefined);
                }}
                maxQuantityLength={MAX_QUANTITY_LENGTH}
                invalid={Boolean(fieldError)}
                unit={manualUnit}
                unitLabel="Expected unit"
                unitChoice={baselineUnits.length > 1 ? "listed" : "fixed"}
                groups={[{ label: "Compatible units", units: baselineUnits }]}
                onUnitChange={(value) => {
                  setEnteredUnit(value);
                  setComparison(undefined);
                }}
              />
            </View>
          ) : (
            <HistoricalChoices
              plantingId={plantingId}
              selected={historicId}
              onSelect={(choice) => {
                setHistoricId(choice.id);
                setFieldError(undefined);
                setComparison(undefined);
              }}
            />
          )}
          {fieldError ? <ErrorNote message={fieldError} /> : null}
          <Button
            label="Compare"
            onPress={submit}
            loading={action.busy}
            disabled={current.loading || Boolean(current.error)}
          />
          {shown && "error" in shown ? <ErrorNote message={shown.error} /> : null}
        </Card>
      ) : null}
      {shown && "result" in shown ? (
        <Card>
          <YieldValue
            title="Baseline yield"
            amount={shown.result.baseline}
            unit={shown.result.unit}
          />
          <Text accessibilityRole="header" style={styles.label}>
            Difference
          </Text>
          <Text accessibilityLiveRegion="polite" style={styles.amount}>
            {`${formatYieldAmount(shown.result.difference, true)} ${shown.result.unit}`}
          </Text>
        </Card>
      ) : null}
    </Screen>
  );
}

// One earlier planting to compare with: its crop, then when and where it grew on lines of their
// own, with a check when it's chosen, like the choices on Statistics.
function ChoiceRow({
  name,
  details,
  selected,
  onPress,
}: {
  name: string;
  details: string[];
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={[name, ...details].join(", ")}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, selected && styles.chosen, pressed && styles.pressed]}
    >
      <View style={styles.choiceText}>
        <Text style={[styles.choiceName, selected && styles.chosenName]}>{name}</Text>
        {details.map((detail) => (
          <Text key={detail} style={styles.choiceDetail}>
            {detail}
          </Text>
        ))}
      </View>
      {selected ? <Ionicons name="checkmark" size={20} color={Palette.actionGreen} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.white,
  },
  chosen: { borderColor: Palette.actionGreen, backgroundColor: Palette.paleGreen },
  pressed: { backgroundColor: Palette.paleGreen },
  choiceText: { flex: 1, gap: 2 },
  choiceName: { color: Palette.forest, fontSize: 15, fontWeight: "500" },
  chosenName: { fontWeight: "700" },
  choiceDetail: { color: Palette.secondaryText, fontSize: 12, lineHeight: 16 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  label: { color: Palette.forest, fontSize: 15, fontWeight: "600" },
  amount: { color: Palette.forest, fontSize: 22, fontWeight: "700" },
  note: { color: Palette.secondaryText, fontSize: 14, lineHeight: 20 },
});
