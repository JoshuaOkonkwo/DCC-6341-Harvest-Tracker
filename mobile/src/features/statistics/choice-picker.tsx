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
  // setting. "title" for a chart title that is also its menu ("Running total ⌄"). "value" for a
  // small label over the chosen value, at the end of a row of figures ("Unit", "g ⌄").
  appearance?: "row" | "chip" | "title" | "value";
  // What a "title" shows in place of the chosen option's name.
  text?: string;
};
export function StatisticsPicker(props: Props) {
  const [visible, setVisible] = useState(false);
  const name = props.value.map(optionName).join(", ") || (props.allowAll ? "All" : "Choose");
  const open = () => setVisible(true);
  return (
    <>
      {props.appearance === "chip" ? (
        <Chip label={`${props.label}: ${name}`} onPress={open} />
      ) : props.appearance === "title" ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${props.label}: ${name}`}
          hitSlop={8}
          onPress={open}
          style={({ pressed }) => [styles.menu, pressed && styles.menuPressed]}
        >
          <Text style={styles.menuTitle}>{props.text ?? name}</Text>
          <Ionicons name="chevron-down" size={18} color={Palette.actionGreen} />
        </Pressable>
      ) : props.appearance === "value" ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${props.label}: ${name}`}
          hitSlop={8}
          onPress={open}
          style={({ pressed }) => [styles.valueMenu, pressed && styles.menuPressed]}
        >
          <Text style={styles.valueLabel}>{props.label}</Text>
          <View style={styles.menu}>
            <Text style={styles.valueText}>{name}</Text>
            <Ionicons name="chevron-down" size={14} color={Palette.actionGreen} />
          </View>
        </Pressable>
      ) : (
        <PickerRow {...props} onPress={open} />
      )}
      {visible ? (
        <Sheet visible onClose={() => setVisible(false)}>
          <PickerList {...props} close={() => setVisible(false)} />
        </Sheet>
      ) : null}
    </>
  );
}

// A choice as a settings row: what it is, what's chosen with the line under it, and a chevron.
function PickerRow({
  label,
  value,
  allowAll,
  onPress,
}: Pick<Props, "label" | "value" | "allowAll"> & { onPress: () => void }) {
  const one = value.length === 1 ? value[0] : undefined;
  const name = value.map(optionName).join(", ") || (allowAll ? "All" : "Choose");
  const detail = one ? optionDetail(one) : undefined;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${name}${detail ? `, ${detail}` : ""}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.rowValue}>
        <Text style={styles.name}>{name}</Text>
        {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={Palette.subtleIcon} />
    </Pressable>
  );
}

// Several choices in one popup, the way a settings screen drills in: it lists them as rows, and
// tapping one shows its options in the same popup, with Back to the rows. One popup rather than one
// over another, which React Native doesn't open reliably. Done closes it.
export function ChoicesSheet({
  title,
  choices,
  onClose,
}: {
  title: string;
  choices: Props[];
  onClose: () => void;
}) {
  const [open, setOpen] = useState<number>();
  const choice = open === undefined ? undefined : choices[open];
  return (
    <Sheet visible onClose={choice ? () => setOpen(undefined) : onClose}>
      {choice ? (
        <PickerList {...choice} back close={() => setOpen(undefined)} />
      ) : (
        <>
          <View style={styles.sheetHeading}>
            <Text accessibilityRole="header" style={styles.sheetTitle}>
              {title}
            </Text>
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={onClose}
              style={({ pressed }) => [styles.headingAction, pressed && styles.menuPressed]}
            >
              <Text style={styles.headingActionText}>Done</Text>
            </Pressable>
          </View>
          <View style={styles.rows}>
            {choices.map((c, index) => (
              <View key={c.label} style={index > 0 && styles.divided}>
                <PickerRow {...c} onPress={() => setOpen(index)} />
              </View>
            ))}
          </View>
        </>
      )}
    </Sheet>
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
// A choice's options, searchable when they come from the server, for inside a popup. With `back`, it
// sits inside ChoicesSheet: a Back link at its top, and closing returns to the list of choices.
function PickerList({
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
  back,
}: Props & { close: () => void; back?: boolean }) {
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
    <>
      {back ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={8}
          onPress={close}
          style={({ pressed }) => [styles.backLink, pressed && styles.menuPressed]}
        >
          <Ionicons name="chevron-back" size={18} color={Palette.actionGreen} />
          <Text style={styles.headingActionText}>Back</Text>
        </Pressable>
      ) : null}
      <Text accessibilityRole="header" style={styles.sheetTitle}>
        {label}
      </Text>
      {/* A short, fixed list (a unit, a chart type) needs no search. */}
      {kind || (options?.length ?? 0) > 6 ? (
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
      ) : null}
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
        {back ? null : <Button label="Close" variant="secondary" onPress={close} />}
      </View>
    </>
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
  menu: { flexDirection: "row", alignItems: "center", gap: 4 },
  sheetHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sheetTitle: { fontSize: 20, color: Palette.forest, fontWeight: "700" },
  headingAction: { minHeight: 44, justifyContent: "center" },
  headingActionText: { color: Palette.actionGreen, fontSize: 16, fontWeight: "600" },
  backLink: { flexDirection: "row", alignItems: "center", gap: 2, minHeight: 44 },
  rows: {
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: 12,
    overflow: "hidden",
  },
  divided: { borderTopWidth: 1, borderTopColor: Palette.border },
  menuPressed: { opacity: 0.6 },
  menuTitle: { color: Palette.forest, fontSize: 18, fontWeight: "600" },
  valueMenu: { alignItems: "flex-end", gap: 2 },
  valueLabel: { color: Palette.secondaryText, fontSize: 12 },
  valueText: { color: Palette.actionGreen, fontSize: 16, fontWeight: "600" },
  chosenName: { fontWeight: "600" },
});
