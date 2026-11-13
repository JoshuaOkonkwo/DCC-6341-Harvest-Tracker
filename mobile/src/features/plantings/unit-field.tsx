import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Chip, chipStyles } from "@/components/ui/chip";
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

type UnitFieldProps = {
  // The bed the planting is in, to suggest units already used on plantings in its garden. Left out
  // where those units don't apply, such as a harvest's yield.
  gardenBedId?: string;
  value: string;
  onChange: (unit: string) => void;
  error?: string;
  // The standard units shown as chips. The planting units unless others are given.
  groups?: UnitGroup[];
};

// A unit, such as for how much was planted. The standard units are chips in labeled rows. Anything
// else is chosen from "Other unit…", which lists units used on this phone (and, given a bed, in its
// garden) and lets a new one be typed. A custom unit, once chosen, shows as its own chip that can be
// cleared.
export function UnitField({
  gardenBedId,
  value,
  onChange,
  error,
  groups = UNIT_GROUPS,
}: UnitFieldProps) {
  const [picking, setPicking] = useState(false);
  const custom = value.trim() !== "" && !isStandardUnit(value, groups) ? value.trim() : undefined;

  return (
    <View style={styles.field}>
      <Text style={styles.label}>Unit</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Unit" style={styles.groups}>
        {groups.map((group) => (
          <View key={group.label} style={styles.group}>
            <Text style={styles.groupLabel}>{group.label}</Text>
            <View style={styles.chips}>
              {group.units.map((unit) => (
                <Chip
                  key={unit}
                  role="radio"
                  label={unit}
                  selected={sameUnit(unit, value)}
                  onPress={() => onChange(unit)}
                />
              ))}
            </View>
          </View>
        ))}
        <View style={styles.group}>
          <Text style={styles.groupLabel}>Other</Text>
          <View style={styles.chips}>
            {custom ? (
              <View style={[chipStyles.chip, chipStyles.selected, styles.customChip]}>
                <Text
                  accessibilityRole="radio"
                  accessibilityState={{ checked: true }}
                  style={[chipStyles.label, chipStyles.selectedLabel]}
                >
                  {custom}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Clear unit ${custom}`}
                  hitSlop={10}
                  onPress={() => onChange("")}
                >
                  <Ionicons name="close" size={16} color={Palette.deepGreen} />
                </Pressable>
              </View>
            ) : null}
            <Chip
              label="Other unit…"
              accessibilityLabel="Other unit"
              onPress={() => setPicking(true)}
            />
          </View>
        </View>
      </View>
      {error ? <ErrorNote message={error} /> : null}

      {picking ? (
        <UnitSheet
          gardenBedId={gardenBedId}
          groups={groups}
          onPick={(unit) => {
            onChange(unit);
            void rememberUnit(unit);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </View>
  );
}

type UnitSheetProps = {
  gardenBedId?: string;
  groups: UnitGroup[];
  onPick: (unit: string) => void;
  onClose: () => void;
};

// Mounted only while open, so the units used in the garden are loaded the first time someone
// actually looks for one.
function UnitSheet({ gardenBedId, groups, onPick, onClose }: UnitSheetProps) {
  const [search, setSearch] = useState("");
  const [recents, setRecents] = useState<string[]>([]);
  const loadUsed = useCallback(
    () => (gardenBedId ? listUsedUnits(gardenBedId) : Promise.resolve(NO_USED_UNITS)),
    [gardenBedId],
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
  // Standard units have their own chips, so only custom ones are listed here.
  const matches = (unit: string) =>
    !isStandardUnit(unit, groups) &&
    (typed === "" || unit.toLocaleLowerCase().includes(typed.toLocaleLowerCase()));
  const shownRecents = recents.filter(matches);
  const shownGarden = (used.data?.thisGarden ?? []).filter((item) => matches(item.unit));
  const shownElsewhere = (used.data?.elsewhere ?? []).filter((item) => matches(item.unit));
  // Measured against what's shown, so typing a standard unit is never met with an empty list.
  const offerNew =
    typed !== "" &&
    ![...shownRecents, ...[...shownGarden, ...shownElsewhere].map((item) => item.unit)].some(
      (unit) => sameUnit(unit, typed),
    );

  return (
    <Sheet visible onClose={onClose}>
      <Text accessibilityRole="header" style={styles.sheetTitle}>
        Choose a unit
      </Text>
      <TextField
        label="Search or type a new unit"
        autoCapitalize="none"
        maxLength={MAX_UNIT_LENGTH}
        value={search}
        onChangeText={setSearch}
      />
      <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
        {offerNew ? <Option label={`+ Use "${typed}"`} onPress={() => onPick(typed)} /> : null}
        {shownRecents.length > 0 ? (
          <Section title="Recent on this phone">
            {shownRecents.map((unit) => (
              <Option key={unit} label={unit} onPress={() => onPick(unit)} />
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
              <UsedOption key={item.unit} item={item} onPick={onPick} />
            ))}
          </Section>
        ) : null}
        {shownElsewhere.length > 0 ? (
          <Section title="Used in your other gardens">
            {shownElsewhere.map((item) => (
              <UsedOption key={item.unit} item={item} onPick={onPick} />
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

function UsedOption({ item, onPick }: { item: UsedUnit; onPick: (unit: string) => void }) {
  return <Option label={item.unit} detail={times(item.count)} onPress={() => onPick(item.unit)} />;
}

function Option({
  label,
  detail,
  onPress,
}: {
  label: string;
  detail?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}, used ${detail}` : label}
      onPress={onPress}
      style={({ pressed }) => [styles.option, pressed && styles.pressed]}
    >
      <Text style={styles.optionLabel}>{label}</Text>
      {detail ? <Text style={styles.optionDetail}>{detail}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  label: { color: Palette.forest, fontSize: 13, fontWeight: "600" },
  groups: { gap: 8 },
  group: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  groupLabel: {
    width: 56,
    paddingTop: 14,
    color: Palette.secondaryText,
    fontSize: 12,
  },
  chips: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  customChip: { flexDirection: "row", alignItems: "center", gap: 8 },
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
  optionLabel: { color: Palette.forest, fontSize: 14, fontWeight: "500" },
  optionDetail: { color: Palette.secondaryText, fontSize: 12 },
  quiet: { color: Palette.secondaryText, fontSize: 13, lineHeight: 19, marginBottom: 12 },
});
