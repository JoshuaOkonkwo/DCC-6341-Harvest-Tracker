import { useCallback } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Chip } from "@/components/ui/chip";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Palette } from "@/constants/palette";
import { useResource } from "@/hooks/use-resource";
import { listClassroomGardens } from "@/features/classrooms/api";
import { listGardenBeds } from "@/features/gardens/api";
import { listPlantings } from "@/features/plantings/api";
import { plantingTitle } from "@/features/plantings/format";

import type { LinkFields } from "./activity-form";

// Beds and plantings are offered from the first page. A bed holds at most 169 plantings, but only
// unfinished ones are offered, and a class garden rarely has more beds than this.
const PAGE_SIZE = 100;

type LinkFieldProps = {
  classroomId: string;
  value: LinkFields;
  onChange: (link: LinkFields) => void;
};

// What the activity is about: none, one of the class's gardens, a bed in it, or a planting in the
// bed. Each choice opens the next, narrower one. Only gardens the person can see are offered.
export function LinkField({ classroomId, value, onChange }: LinkFieldProps) {
  const loadGardens = useCallback(() => listClassroomGardens(classroomId), [classroomId]);
  const gardens = useResource(loadGardens);

  return (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>Garden</Text>
        <Text style={styles.optional}>Optional</Text>
      </View>
      <Text style={styles.helper}>
        Point students at one of this class&apos;s gardens, beds, or plantings.
      </Text>
      {gardens.error && !gardens.data ? (
        <LoadFailed message={gardens.error.message} onRetry={gardens.reload} />
      ) : !gardens.data ? (
        <LoadingNote label="Loading gardens…" />
      ) : gardens.data.items.length === 0 ? (
        <Text style={styles.helper}>This class has no gardens yet.</Text>
      ) : (
        <Choices
          label="Garden"
          options={[
            { id: undefined, label: "None" },
            ...gardens.data.items.map((garden) => ({ id: garden.id, label: garden.name })),
          ]}
          value={value.gardenId}
          onChange={(gardenId) => onChange(gardenId ? { gardenId } : {})}
        />
      )}
      {value.gardenId ? (
        <BedChoices
          gardenId={value.gardenId}
          value={value.gardenBedId}
          onChange={(gardenBedId) =>
            onChange({ gardenId: value.gardenId, ...(gardenBedId ? { gardenBedId } : {}) })
          }
        />
      ) : null}
      {value.gardenId && value.gardenBedId ? (
        <PlantingChoices
          gardenBedId={value.gardenBedId}
          value={value.plantingId}
          onChange={(plantingId) =>
            onChange({
              gardenId: value.gardenId,
              gardenBedId: value.gardenBedId,
              ...(plantingId ? { plantingId } : {}),
            })
          }
        />
      ) : null}
    </View>
  );
}

// A garden's beds as chips. wholeLabel is the first chip, choosing no bed; null leaves it out, when a
// bed must be chosen.
export function BedChoices({
  gardenId,
  value,
  onChange,
  wholeLabel = "Whole garden",
}: {
  gardenId: string;
  value: string | undefined;
  onChange: (gardenBedId: string | undefined) => void;
  wholeLabel?: string | null;
}) {
  const load = useCallback(() => listGardenBeds(gardenId, { limit: PAGE_SIZE }), [gardenId]);
  const beds = useResource(load);
  if (beds.error && !beds.data) {
    return <LoadFailed message={beds.error.message} onRetry={beds.reload} />;
  }
  if (!beds.data) return <LoadingNote label="Loading beds…" />;
  if (beds.data.items.length === 0) return null;
  return (
    <Choices
      label="Bed"
      options={[
        ...(wholeLabel === null ? [] : [{ id: undefined, label: wholeLabel }]),
        ...beds.data.items.map((bed) => ({ id: bed.id, label: bed.name })),
      ]}
      value={value}
      onChange={onChange}
    />
  );
}

// A bed's unfinished plantings as chips, the same way.
export function PlantingChoices({
  gardenBedId,
  value,
  onChange,
  wholeLabel = "Whole bed",
}: {
  gardenBedId: string;
  value: string | undefined;
  onChange: (plantingId: string | undefined) => void;
  wholeLabel?: string | null;
}) {
  const load = useCallback(() => listPlantings(gardenBedId, { limit: PAGE_SIZE }), [gardenBedId]);
  const plantings = useResource(load);
  if (plantings.error && !plantings.data) {
    return <LoadFailed message={plantings.error.message} onRetry={plantings.reload} />;
  }
  if (!plantings.data) return <LoadingNote label="Loading plantings…" />;
  // A finished planting stays offered if it is the one already chosen.
  const offered = plantings.data.items.filter(
    (planting) => planting.status !== "completed" || planting.id === value,
  );
  if (offered.length === 0) return null;
  return (
    <Choices
      label="Planting"
      options={[
        ...(wholeLabel === null ? [] : [{ id: undefined, label: wholeLabel }]),
        ...offered.map((planting) => ({ id: planting.id, label: plantingTitle(planting) })),
      ]}
      value={value}
      onChange={onChange}
    />
  );
}

export function Choices({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: string | undefined; label: string }[];
  value: string | undefined;
  onChange: (id: string | undefined) => void;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.choices}>
      <Text style={styles.subLabel}>{label}</Text>
      <View style={styles.chips}>
        {options.map((option) => (
          <Chip
            key={option.id ?? "none"}
            role="radio"
            label={option.label}
            selected={option.id === value}
            onPress={() => onChange(option.id)}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 10 },
  labelRow: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  label: { color: Palette.forest, fontSize: 13, fontWeight: "600" },
  optional: { color: Palette.secondaryText, fontSize: 12 },
  helper: { color: Palette.secondaryText, fontSize: 12, lineHeight: 17 },
  choices: { gap: 6 },
  subLabel: { color: Palette.secondaryText, fontSize: 12, fontWeight: "600" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
