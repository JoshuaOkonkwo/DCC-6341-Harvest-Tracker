import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { DateField } from "@/components/ui/date-field";
import { ErrorNote } from "@/components/ui/error-note";
import { TextField } from "@/components/ui/text-field";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import type { PickedPhoto } from "@/features/plantings/photo-picker";

import {
  emptyObservation,
  MAX_MEASUREMENTS,
  MAX_METRIC_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_PHOTOS,
  MAX_UNIT_LENGTH,
  MAX_VALUE_LENGTH,
  sameMetric,
  SUGGESTED_METRICS,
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
}: ObservationFormViewProps) {
  const [fields, setFields] = useState<ObservationFields>(() => initial ?? emptyObservation());
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [errors, setErrors] = useState<ObservationErrors>({});
  const nextKey = useRef(fields.measurements.length);
  const submitting = useAction();

  const unused = SUGGESTED_METRICS.filter(
    (suggestion) =>
      !fields.measurements.some((row) => sameMetric(row.metricName, suggestion.metricName)),
  );
  const roomForMore = fields.measurements.length < MAX_MEASUREMENTS;

  function addRow(row: Omit<MeasurementFields, "key">) {
    nextKey.current += 1;
    const key = `m${nextKey.current}`;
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
    const checked = validateObservation(fields, { plantedAt, photoCount: chosen.length });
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
          return (
            <View key={row.key} accessibilityLabel={`Measurement ${index + 1}`} style={styles.row}>
              <TextField
                label="Measurement"
                placeholder="e.g. height"
                maxLength={MAX_METRIC_LENGTH}
                value={row.metricName}
                onChangeText={(metricName) => changeRow(row.key, { metricName })}
                error={rowErrors.metricName}
              />
              <View style={styles.pair}>
                <View style={styles.half}>
                  <TextField
                    label="Value"
                    placeholder="e.g. 18"
                    keyboardType="decimal-pad"
                    maxLength={MAX_VALUE_LENGTH}
                    value={row.value}
                    onChangeText={(value) => changeRow(row.key, { value })}
                    error={rowErrors.value}
                  />
                </View>
                <View style={styles.half}>
                  <TextField
                    label="Unit"
                    placeholder="e.g. cm"
                    autoCapitalize="none"
                    maxLength={MAX_UNIT_LENGTH}
                    value={row.unit}
                    onChangeText={(unit) => changeRow(row.key, { unit })}
                    error={rowErrors.unit}
                  />
                </View>
              </View>
              <Button
                label="Remove"
                accessibilityLabel={`Remove measurement ${index + 1}`}
                variant="secondary"
                disabled={submitting.busy}
                onPress={() => removeRow(row.key)}
              />
            </View>
          );
        })}
        {roomForMore ? (
          <>
            {unused.length > 0 ? (
              <View style={styles.chips}>
                {unused.map((suggestion) => (
                  <Chip
                    key={suggestion.metricName}
                    label={`+ ${suggestion.metricName}`}
                    accessibilityLabel={`Add ${suggestion.metricName}`}
                    onPress={() => addRow({ ...suggestion, value: "" })}
                  />
                ))}
              </View>
            ) : null}
            <Button
              label="Add another measurement"
              variant="secondary"
              disabled={submitting.busy}
              onPress={() => addRow({ metricName: "", value: "", unit: "" })}
            />
          </>
        ) : null}
      </View>

      <TextField
        label="Notes"
        optional
        multiline
        placeholder="e.g. First flowers opened"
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

const styles = StyleSheet.create({
  form: { gap: 16 },
  section: { gap: 10 },
  labelRow: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  label: { color: Palette.forest, fontSize: 13, fontWeight: "600" },
  optional: { color: Palette.secondaryText, fontSize: 12 },
  row: {
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  pair: { flexDirection: "row", gap: 8 },
  half: { flex: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
