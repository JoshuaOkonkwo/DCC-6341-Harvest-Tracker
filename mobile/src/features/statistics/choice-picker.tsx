import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { TextField } from "@/components/ui/text-field";
import { Chip } from "@/components/ui/chip";
import { LoadFailed } from "@/components/ui/load-failed";
import { Palette } from "@/constants/palette";
import { errorMessage } from "@/lib/api";
import { listStatisticsChoices, type StatisticsOption, type StatisticsPlanting } from "./api";

// What a choice is called, and the line under it: a planting's crop, then where it grows and when;
// an organization garden's organization.
export function optionName(option: StatisticsOption | StatisticsPlanting) {
  const planting = option as Partial<StatisticsPlanting>;
  if (!planting.cropName) return option.label;
  return planting.variety ? `${planting.cropName} (${planting.variety})` : planting.cropName;
}
export function optionDetail(option: StatisticsOption | StatisticsPlanting) {
  const planting = option as Partial<StatisticsPlanting>;
  if (!planting.cropName) return option.detail ?? undefined;
  // The planting date on a line of its own, under where it grows.
  const planted = planting.plantedAt
    ? `\nPlanted ${new Date(planting.plantedAt).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })}`
    : "";
  return `${planting.bedName}, ${planting.gardenName}${planted}`;
}

type Props = {
  label: string;
  kind?: "gardens" | "crops" | "plantings";
  gardenId?: string;
  crop?: string;
  options?: StatisticsOption[];
  value: StatisticsOption[];
  multiple?: boolean;
  allowAll?: boolean;
  onChange: (values: StatisticsOption[]) => void;
  // "row" for what the page shows (Garden, Crop, Planting), in a LinkGroup. "chip" for a small
  // setting of the chart (Measurement, Unit).
  appearance?: "row" | "chip";
};
export function StatisticsPicker(props: Props) {
  const [visible, setVisible] = useState(false);
  const one = props.value.length === 1 ? props.value[0] : undefined;
  const name = props.value.map(optionName).join(", ") || (props.allowAll ? "All" : "Choose");
  const detail = one ? optionDetail(one) : undefined;
  const open = () => setVisible(true);
  return (
    <>
      {props.appearance === "chip" ? (
        <Chip label={`${props.label}: ${name}`} onPress={open} />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${props.label}: ${name}${detail ? `, ${detail}` : ""}`}
          onPress={open}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <Text style={styles.rowLabel}>{props.label}</Text>
          <View style={styles.rowValue}>
            <Text style={styles.name}>{name}</Text>
            {detail ? <Text style={styles.detail}>{detail}</Text> : null}
          </View>
          <Ionicons name="chevron-forward" size={18} color={Palette.subtleIcon} />
        </Pressable>
      )}
      {visible ? <PickerSheet {...props} close={() => setVisible(false)} /> : null}
    </>
  );
}

// One choice in the sheet: its name, the line under it, and a check when it's chosen.
function OptionRow({
  name,
  detail,
  selected,
  onPress,
}: {
  name: string;
  detail?: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={detail ? `${name}, ${detail}` : name}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.option, selected && styles.chosen, pressed && styles.pressed]}
    >
      <View style={styles.rowValue}>
        <Text style={[styles.name, selected && styles.chosenName]}>{name}</Text>
        {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      </View>
      {selected ? <Ionicons name="checkmark" size={20} color={Palette.actionGreen} /> : null}
    </Pressable>
  );
}
function PickerSheet({
  label,
  kind,
  gardenId,
  crop,
  options,
  value,
  multiple,
  allowAll,
  onChange,
  close,
}: Props & { close: () => void }) {
  const [draft, setDraft] = useState(value);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<StatisticsOption[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState<string | undefined>();
  const load = useCallback(
    (signal: AbortSignal) =>
      kind
        ? listStatisticsChoices(kind, { gardenId, crop, q, cursor: page }, signal)
        : Promise.resolve({
            items: (options ?? []).filter((o) => o.label.toLowerCase().includes(q.toLowerCase())),
            nextCursor: null,
          }),
    [kind, gardenId, crop, q, page, options],
  );
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setItems((current) => (page ? [...current, ...result.items] : result.items));
          setCursor(result.nextCursor);
        }
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [load, page, revision]);
  function choose(option: StatisticsOption) {
    if (!multiple) {
      onChange([option]);
      close();
      return;
    }
    setDraft((current) =>
      current.some((o) => o.id === option.id)
        ? current.filter((o) => o.id !== option.id)
        : current.length < 3
          ? [...current, option]
          : current,
    );
  }
  return (
    <Sheet visible onClose={close}>
      <Text
        accessibilityRole="header"
        style={{ fontSize: 20, color: Palette.forest, fontWeight: "700" }}
      >
        {label}
      </Text>
      <TextField
        label={`Search ${label.toLowerCase()}`}
        value={q}
        onChangeText={(text) => {
          setLoading(true);
          setError(null);
          setQ(text);
          setPage(undefined);
          setItems([]);
        }}
      />
      {multiple ? <Text>Choose up to three. {draft.length} selected.</Text> : null}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
        {allowAll ? (
          <OptionRow
            name="All"
            selected={value.length === 0}
            onPress={() => {
              onChange([]);
              close();
            }}
          />
        ) : null}
        {draft
          .filter((o) => !items.some((item) => item.id === o.id))
          .map((o) => (
            <OptionRow
              key={o.id}
              name={optionName(o)}
              detail={optionDetail(o)}
              selected
              onPress={() => choose(o)}
            />
          ))}
        {items.map((o) => (
          <OptionRow
            key={o.id}
            name={optionName(o)}
            detail={optionDetail(o)}
            selected={draft.some((v) => v.id === o.id)}
            onPress={() => choose(o)}
          />
        ))}
        {!loading && !items.length && !error ? <Text>No matching choices.</Text> : null}
        {error ? (
          <LoadFailed
            message={error}
            onRetry={() => {
              setLoading(true);
              setError(null);
              setRevision((v) => v + 1);
            }}
          />
        ) : null}
        {loading ? (
          <Text accessibilityRole="status">Loading choices...</Text>
        ) : cursor ? (
          <Button
            label="Load more"
            variant="secondary"
            onPress={() => {
              setLoading(true);
              setError(null);
              setPage(cursor);
            }}
          />
        ) : null}
      </ScrollView>
      <View style={{ gap: 8 }}>
        {multiple ? (
          <Button
            label="Apply selection"
            disabled={!draft.length}
            onPress={() => {
              onChange(draft);
              close();
            }}
          />
        ) : null}
        <Button label="Close" variant="secondary" onPress={close} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  pressed: { backgroundColor: Palette.paleGreen },
  rowLabel: { width: 72, color: Palette.secondaryText, fontSize: 13 },
  rowValue: { flex: 1, gap: 2 },
  name: { color: Palette.forest, fontSize: 15, fontWeight: "500" },
  detail: { color: Palette.secondaryText, fontSize: 12, lineHeight: 16 },
  option: {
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
  chosenName: { fontWeight: "600" },
});
