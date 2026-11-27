import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadingNote } from "@/components/ui/loading-note";
import { Sheet } from "@/components/ui/sheet";
import { TextField } from "@/components/ui/text-field";
import { Palette } from "@/constants/palette";
import { useResource } from "@/hooks/use-resource";

import { MAX_UNIT_LENGTH } from "./planting-form";
import { getRecentUnits, rememberUnit } from "./recent-units";
import { isStandardUnit, sameUnit, UNIT_GROUPS, type UnitGroup } from "./units";
import { listUsedUnits, type UsedUnit } from "./units-api";

type QuantityUnitFieldProps = {
  // The field's label, such as "Quantity" or "Amount". It names the number; the unit button
  // announces itself as "Unit".
  label: string;
  quantity: string;
  onQuantityChange: (quantity: string) => void;
  quantityPlaceholder?: string;
  maxQuantityLength: number;
  quantityError?: string;
  unit: string;
  onUnitChange: (unit: string) => void;
  unitError?: string;
  // The bed the planting is in, to suggest units already used on plantings in its garden. Left out
  // where those units don't apply, such as a harvest's yield.
  gardenBedId?: string;
  // The standard units listed first in the picker. The planting units unless others are given.
  groups?: UnitGroup[];
};

// An amount and its unit as one field: the number on the left and, past a divider, the unit, such
// as "30 | seeds ▾". The unit opens a sheet that lists the standard units, then units used on this
// phone (and, given a bed, in its garden), and lets a new one be typed. With no unit chosen, the
// button says "Unit" in placeholder grey.
export function QuantityUnitField({
  label,
  quantityError,
  unitError,
  ...input
}: QuantityUnitFieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <AmountUnitInput label={label} invalid={Boolean(quantityError || unitError)} {...input} />
      {quantityError ? <ErrorNote message={quantityError} /> : null}
      {unitError ? <ErrorNote message={unitError} /> : null}
    </View>
  );
}

type AmountUnitInputProps = Omit<QuantityUnitFieldProps, "quantityError" | "unitError"> & {
  // What a screen reader calls the unit button, before the unit itself. "Unit" unless given, as
  // when several of these share a screen.
  unitLabel?: string;
  invalid?: boolean;
  // How the unit is chosen. "any": from the sheet, which also lists units used before and takes a
  // new one. "listed": only from `groups`. "fixed": not at all; `unit` is shown as plain text, as
  // for a count.
  unitChoice?: "any" | "listed" | "fixed";
};

// The box of QuantityUnitField on its own, without a label above it or errors below, for rows that
// name themselves, such as an observation's measurements. `label` is what a screen reader calls the
// number.
export function AmountUnitInput({
  label,
  quantity,
  onQuantityChange,
  quantityPlaceholder,
  maxQuantityLength,
  unit,
  onUnitChange,
  gardenBedId,
  groups = UNIT_GROUPS,
  unitLabel = "Unit",
  invalid = false,
  unitChoice = "any",
}: AmountUnitInputProps) {
  const [picking, setPicking] = useState(false);
  const [focused, setFocused] = useState(false);
  const chosen = unit.trim() !== "" ? unit.trim() : undefined;

  return (
    <>
      <View style={[styles.box, focused && styles.focused, invalid && styles.invalid]}>
        <TextInput
          accessibilityLabel={label}
          value={quantity}
          onChangeText={onQuantityChange}
          placeholder={quantityPlaceholder}
          placeholderTextColor={Palette.subtleIcon}
          keyboardType="decimal-pad"
          returnKeyType="done"
          // A value already over the limit (saved before the limit was lowered) is left alone, as
          // in TextField: Android would cut it short.
          maxLength={quantity.length > maxQuantityLength ? undefined : maxQuantityLength}
          // No autofill, as in TextField: phones guess at number fields and tint them.
          importantForAutofill="no"
          textContentType="none"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={styles.input}
        />
        <View style={styles.divider} />
        {unitChoice === "fixed" ? (
          <View style={styles.unitFixed}>
            <Text numberOfLines={1} style={styles.unitFixedText}>
              {chosen}
            </Text>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={chosen ? `${unitLabel}, ${chosen}` : `${unitLabel}, not chosen`}
            accessibilityHint="Opens the list of units."
            onPress={() => setPicking(true)}
            style={({ pressed }) => [styles.unitButton, pressed && styles.unitPressed]}
          >
            <Text numberOfLines={1} style={[styles.unitText, !chosen && styles.unitPlaceholder]}>
              {chosen ?? "Unit"}
            </Text>
            <Ionicons
              name="chevron-down"
              size={16}
              color={chosen ? Palette.deepGreen : Palette.subtleIcon}
            />
          </Pressable>
        )}
      </View>

      {picking ? (
        <UnitSheet
          gardenBedId={gardenBedId}
          groups={groups}
          listedOnly={unitChoice === "listed"}
          value={unit}
          onPick={(picked) => {
            onUnitChange(picked);
            void rememberUnit(picked);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </>
  );
}

type UnitSheetProps = {
  gardenBedId?: string;
  groups: UnitGroup[];
  // The unit chosen now, ticked in the lists.
  value: string;
  // Offers only `groups`: no search, no units used before, and no new unit.
  listedOnly?: boolean;
  onPick: (unit: string) => void;
  onClose: () => void;
};

// Mounted only while open, so the units used in the garden are loaded the first time someone
// actually looks for one.
function UnitSheet({ gardenBedId, groups, value, listedOnly, onPick, onClose }: UnitSheetProps) {
  const [search, setSearch] = useState("");
  const [recents, setRecents] = useState<string[]>([]);
  const loadUsed = useCallback(
    () =>
      gardenBedId && !listedOnly ? listUsedUnits(gardenBedId) : Promise.resolve(NO_USED_UNITS),
    [gardenBedId, listedOnly],
  );
  const used = useResource(loadUsed);

  useEffect(() => {
    let current = true;
    void getRecentUnits().then((units) => {
      if (current) setRecents(units);
    });
    return () => {
      current = false;
    };
  }, []);

  const typed = search.trim();
  const found = (unit: string) =>
    typed === "" || unit.toLocaleLowerCase().includes(typed.toLocaleLowerCase());
  // The standard units are listed in their own groups, so the other lists hold only custom ones.
  const shownGroups = groups
    .map((group) => ({ ...group, units: group.units.filter(found) }))
    .filter((group) => group.units.length > 0);
  const matches = (unit: string) => !isStandardUnit(unit, groups) && found(unit);
  const shownRecents = listedOnly ? [] : recents.filter(matches);
  const shownGarden = (used.data?.thisGarden ?? []).filter((item) => matches(item.unit));
  const shownElsewhere = (used.data?.elsewhere ?? []).filter((item) => matches(item.unit));
  const shownUnits = [
    ...shownGroups.flatMap((group) => group.units),
    ...shownRecents,
    ...[...shownGarden, ...shownElsewhere].map((item) => item.unit),
  ];
  const offerNew = typed !== "" && !shownUnits.some((unit) => sameUnit(unit, typed));
  const isChosen = (unit: string) => sameUnit(unit, value);

  return (
    <Sheet visible onClose={onClose}>
      <Text accessibilityRole="header" style={styles.sheetTitle}>
        Choose a unit
      </Text>
      {listedOnly ? null : (
        <TextField
          label="Search or type a new unit"
          autoCapitalize="none"
          maxLength={MAX_UNIT_LENGTH}
          value={search}
          onChangeText={setSearch}
        />
      )}
      <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
        {offerNew ? <Option label={`+ Use "${typed}"`} onPress={() => onPick(typed)} /> : null}
        {shownGroups.map((group) => (
          <Section key={group.label} title={group.label}>
            {group.units.map((unit) => (
              <Option
                key={unit}
                label={unit}
                selected={isChosen(unit)}
                onPress={() => onPick(unit)}
              />
            ))}
          </Section>
        ))}
        {shownRecents.length > 0 ? (
          <Section title="Recent on this phone">
            {shownRecents.map((unit) => (
              <Option
                key={unit}
                label={unit}
                selected={isChosen(unit)}
                onPress={() => onPick(unit)}
              />
            ))}
          </Section>
        ) : null}
        {used.loading ? <LoadingNote label="Loading units…" /> : null}
        {used.error ? (
          <Text style={styles.quiet}>
            Units used before couldn&apos;t be loaded. You can still type one.
          </Text>
        ) : null}
        {shownGarden.length > 0 ? (
          <Section title="Used in this garden">
            {shownGarden.map((item) => (
              <UsedOption
                key={item.unit}
                item={item}
                selected={isChosen(item.unit)}
                onPick={onPick}
              />
            ))}
          </Section>
        ) : null}
        {shownElsewhere.length > 0 ? (
          <Section title="Used in your other gardens">
            {shownElsewhere.map((item) => (
              <UsedOption
                key={item.unit}
                item={item}
                selected={isChosen(item.unit)}
                onPick={onPick}
              />
            ))}
          </Section>
        ) : null}
      </ScrollView>
      <Button label="Cancel" variant="secondary" onPress={onClose} />
    </Sheet>
  );
}

const NO_USED_UNITS = { thisGarden: [], elsewhere: [] };

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function times(count: number) {
  return count === 1 ? "1 time" : `${count} times`;
}

function UsedOption({
  item,
  selected,
  onPick,
}: {
  item: UsedUnit;
  selected: boolean;
  onPick: (unit: string) => void;
}) {
  return (
    <Option
      label={item.unit}
      detail={times(item.count)}
      selected={selected}
      onPress={() => onPick(item.unit)}
    />
  );
}

function Option({
  label,
  detail,
  selected = false,
  onPress,
}: {
  label: string;
  detail?: string;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}, used ${detail}` : label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        selected && styles.optionSelected,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.optionLabel, selected && styles.optionLabelSelected]}>{label}</Text>
      <View style={styles.optionEnd}>
        {detail ? <Text style={styles.optionDetail}>{detail}</Text> : null}
        {selected ? <Ionicons name="checkmark" size={18} color={Palette.deepGreen} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { color: Palette.forest, fontSize: 13, fontWeight: "600" },
  // Drawn like TextField's input, with the number and the unit inside one outline.
  box: {
    flexDirection: "row",
    alignItems: "stretch",
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.paleGreen,
    overflow: "hidden",
  },
  focused: { borderColor: Palette.actionGreen },
  invalid: { backgroundColor: Palette.invalidFill, borderColor: Palette.errorOutline },
  input: {
    flex: 1,
    minHeight: 44,
    color: Palette.forest,
    fontSize: 14,
    paddingHorizontal: 14,
  },
  divider: { width: 1, marginVertical: 8, backgroundColor: Palette.supportingBorder },
  unitButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    minWidth: 80,
    maxWidth: "50%",
    paddingHorizontal: 12,
  },
  unitPressed: { backgroundColor: Palette.greenHighlight },
  // A unit that can't be changed reads as part of the value, in quieter text and with no arrow.
  unitFixed: { justifyContent: "center", minWidth: 64, paddingHorizontal: 12 },
  unitFixedText: { color: Palette.secondaryText, fontSize: 14 },
  unitText: { flexShrink: 1, color: Palette.forest, fontSize: 14, fontWeight: "600" },
  unitPlaceholder: { color: Palette.subtleIcon, fontWeight: "400" },
  pressed: { backgroundColor: Palette.paleGreen },
  sheetTitle: { color: Palette.forest, fontSize: 18, fontWeight: "700" },
  list: { flexGrow: 0 },
  section: { gap: 2, marginBottom: 12 },
  sectionTitle: {
    color: Palette.secondaryText,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.7,
    textTransform: "uppercase",
    marginBottom: 4,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  optionSelected: { backgroundColor: Palette.selectedGreen },
  optionLabel: { color: Palette.forest, fontSize: 14, fontWeight: "500" },
  optionLabelSelected: { fontWeight: "700" },
  optionEnd: { flexDirection: "row", alignItems: "center", gap: 8 },
  optionDetail: { color: Palette.secondaryText, fontSize: 12 },
  quiet: { color: Palette.secondaryText, fontSize: 13, lineHeight: 19, marginBottom: 12 },
});
