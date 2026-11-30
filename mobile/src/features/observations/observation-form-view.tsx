import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { DateField } from "@/components/ui/date-field";
import { ErrorNote } from "@/components/ui/error-note";
import { TextField } from "@/components/ui/text-field";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import type { PickedPhoto } from "@/features/plantings/photo-picker";
import { AmountUnitInput } from "@/features/plantings/unit-field";

import {
  emptyObservation,
  MAX_MEASUREMENTS,
  MAX_METRIC_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_PHOTOS,
  MAX_VALUE_LENGTH,
  LENGTH_UNIT_GROUP,
  OBSERVATION_UNIT_GROUPS,
  sameMetric,
  SUGGESTED_METRICS,
  suggestionFor,
  validateObservation,
  type MeasurementFields,
  type ObservationErrors,
  type ObservationFields,
  type ObservationValues,
} from "./observation-form";
import { PhotosField } from "./photos-field";

type ObservationFormViewProps = {
  // The planting's date, which the observation can't be before.
  plantedAt: string;
  // Photos need upload_photo. Without it the photo field is left out.
  canAddPhotos: boolean;
  submitLabel: string;
  // Gets the checked values and any photos chosen. If it rejects, the reason is shown and what was
  // entered stays.
  onSubmit: (values: ObservationValues, photos: PickedPhoto[]) => Promise<unknown>;
  onCancel?: () => void;
  initial?: ObservationFields;
  // Photos the observation already has, when editing one, so it may drop its notes and
  // measurements and keep just them.
  existingPhotoCount?: number;
};

// The form for recording an observation: when, any measurements, notes, and photos. It checks
// everything before asking the server, and keeps what was entered after any error.
export function ObservationFormView({
  plantedAt,
  canAddPhotos,
  submitLabel,
  onSubmit,
  onCancel,
  initial,
  existingPhotoCount = 0,
}: ObservationFormViewProps) {
  const [fields, setFields] = useState<ObservationFields>(() => initial ?? emptyObservation());
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [errors, setErrors] = useState<ObservationErrors>({});
  const nextKey = useRef(fields.measurements.length);
  // Rows whose name is typed, from "Other…". A suggested measurement's name is its label instead.
  const [typedKeys, setTypedKeys] = useState(
    () =>
      new Set(
        fields.measurements.filter((row) => !suggestionFor(row.metricName)).map((row) => row.key),
      ),
  );
  const submitting = useAction();

  const unused = SUGGESTED_METRICS.filter(
    (suggestion) =>
      !fields.measurements.some((row) => sameMetric(row.metricName, suggestion.metricName)),
  );
  const roomForMore = fields.measurements.length < MAX_MEASUREMENTS;

  function addRow(row: Omit<MeasurementFields, "key">, { typed = false } = {}) {
    nextKey.current += 1;
    const key = `m${nextKey.current}`;
    if (typed) setTypedKeys((current) => new Set(current).add(key));
    setFields((current) => ({
      ...current,
      measurements: [...current.measurements, { key, ...row }],
    }));
  }

  function changeRow(key: string, change: Partial<MeasurementFields>) {
    setFields((current) => ({
      ...current,
      measurements: current.measurements.map((row) =>
        row.key === key ? { ...row, ...change } : row,
      ),
    }));
  }

  function removeRow(key: string) {
    setFields((current) => ({
      ...current,
      measurements: current.measurements.filter((row) => row.key !== key),
    }));
  }

  async function submit() {
    const chosen = canAddPhotos ? photos : [];
    const checked = validateObservation(fields, {
      plantedAt,
      photoCount: chosen.length + existingPhotoCount,
    });
    if ("errors" in checked) {
      setErrors(checked.errors);
      return;
    }
    setErrors({});
    await submitting.run(() => onSubmit(checked.values, chosen));
  }

  return (
    <View style={styles.form}>
      <DateField
        label="Date"
        value={fields.observedOn}
        onChangeText={(observedOn) => setFields((current) => ({ ...current, observedOn }))}
        error={errors.observedOn}
      />
      <DateField
        label="Time"
        mode="time"
        value={fields.observedTime}
        onChangeText={(observedTime) => setFields((current) => ({ ...current, observedTime }))}
        error={errors.observedTime}
      />

      <View style={styles.section}>
        <View style={styles.labelRow}>
          <Text style={styles.label}>Measurements</Text>
          <Text style={styles.optional}>Optional</Text>
        </View>
        {fields.measurements.map((row, index) => {
          const rowErrors = errors.measurements?.[row.key] ?? {};
          const typed = typedKeys.has(row.key);
          // A suggested measurement keeps to its kind's units: a size to a length, a count to
          // "count". A typed one can use any unit.
          const suggestion = typed ? undefined : suggestionFor(row.metricName);
          const name = row.metricName.trim() ? capitalize(row.metricName.trim()) : undefined;
          // What a screen reader calls the row's parts: by its name, or by its place in the list
          // while a typed one has none.
          const called = name ?? `Measurement ${index + 1}`;
          const messages = [rowErrors.metricName, rowErrors.value, rowErrors.unit].filter(
            (message): message is string => Boolean(message),
          );
          return (
            <View key={row.key} style={styles.measurement}>
              <View style={styles.row}>
                {typed ? (
                  <TextInput
                    accessibilityLabel={`Measurement ${index + 1} name`}
                    placeholder="Name"
                    placeholderTextColor={Palette.subtleIcon}
                    maxLength={MAX_METRIC_LENGTH}
                    value={row.metricName}
                    onChangeText={(metricName) => changeRow(row.key, { metricName })}
                    importantForAutofill="no"
                    textContentType="none"
                    style={[styles.nameInput, rowErrors.metricName ? styles.invalid : undefined]}
                  />
                ) : (
                  <Text style={styles.name}>{name}</Text>
                )}
                <View style={styles.amount}>
                  <AmountUnitInput
                    label={called}
                    unitLabel={`${called} unit`}
                    quantity={row.value}
                    onQuantityChange={(value) => changeRow(row.key, { value })}
                    maxQuantityLength={MAX_VALUE_LENGTH}
                    unit={row.unit}
                    onUnitChange={(unit) => changeRow(row.key, { unit })}
                    groups={
                      suggestion?.kind === "size" ? [LENGTH_UNIT_GROUP] : OBSERVATION_UNIT_GROUPS
                    }
                    unitChoice={
                      !suggestion ? "any" : suggestion.kind === "size" ? "listed" : "fixed"
                    }
                    invalid={Boolean(rowErrors.value || rowErrors.unit)}
                  />
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${called.toLowerCase()}`}
                  disabled={submitting.busy}
                  hitSlop={6}
                  onPress={() => removeRow(row.key)}
                  style={({ pressed }) => [styles.remove, pressed && styles.removePressed]}
                >
                  <Ionicons name="close" size={20} color={Palette.secondaryText} />
                </Pressable>
              </View>
              {messages.map((message) => (
                <ErrorNote key={message} message={message} />
              ))}
            </View>
          );
        })}
        {roomForMore ? (
          <View style={styles.addChips}>
            {unused.map((suggestion) => (
              <Chip
                key={suggestion.metricName}
                label={`+ ${capitalize(suggestion.metricName)}`}
                accessibilityLabel={`Add ${suggestion.metricName}`}
                onPress={() =>
                  addRow({ metricName: suggestion.metricName, unit: suggestion.unit, value: "" })
                }
              />
            ))}
            <Chip
              label="+ Other…"
              accessibilityLabel="Add another measurement"
              onPress={() => addRow({ metricName: "", value: "", unit: "" }, { typed: true })}
            />
          </View>
        ) : null}
      </View>

      <TextField
        label="Notes"
        optional
        multiline
        maxLength={MAX_NOTES_LENGTH}
        value={fields.notes}
        onChangeText={(notes) => setFields((current) => ({ ...current, notes }))}
        error={errors.notes}
      />

      {canAddPhotos ? (
        <PhotosField
          photos={photos}
          onChange={setPhotos}
          max={MAX_PHOTOS}
          disabled={submitting.busy}
        />
      ) : null}

      {errors.form ? <ErrorNote message={errors.form} /> : null}
      {submitting.error ? <ErrorNote message={submitting.error} /> : null}
      <Button label={submitLabel} loading={submitting.busy} onPress={submit} />
      {onCancel ? (
        <Button label="Cancel" variant="secondary" disabled={submitting.busy} onPress={onCancel} />
      ) : null}
    </View>
  );
}

// "leaf count" reads "Leaf count" as a label. What's saved keeps the name as given.
function capitalize(text: string) {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

const styles = StyleSheet.create({
  form: { gap: 16 },
  section: { gap: 10 },
  labelRow: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  label: { color: Palette.forest, fontSize: 13, fontWeight: "600" },
  optional: { color: Palette.secondaryText, fontSize: 12 },
  measurement: { gap: 6 },
  // One line per measurement: its name, the amount and unit, and a remove button.
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { width: 96, color: Palette.forest, fontSize: 14, fontWeight: "600" },
  // Drawn like a garden data field (TextField), narrowed to the name column.
  nameInput: {
    width: 96,
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.paleGreen,
    color: Palette.forest,
    fontSize: 14,
    paddingHorizontal: 10,
  },
  invalid: { backgroundColor: Palette.invalidFill, borderColor: Palette.errorOutline },
  amount: { flex: 1 },
  remove: {
    width: 32,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },
  removePressed: { backgroundColor: Palette.paleGreen },
  // The suggestions and "+ Other…" as one wrapping row of chips.
  addChips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
