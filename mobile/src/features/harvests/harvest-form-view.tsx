import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { DateField } from "@/components/ui/date-field";
import { ErrorNote } from "@/components/ui/error-note";
import { TextField } from "@/components/ui/text-field";
import { useAction } from "@/hooks/use-action";
import { PhotosField } from "@/features/observations/photos-field";
import type { PickedPhoto } from "@/features/plantings/photo-picker";
import { UnitField } from "@/features/plantings/unit-field";

import {
  emptyHarvest,
  HARVEST_UNIT_GROUPS,
  MAX_DESTINATION_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_PHOTOS,
  MAX_QUANTITY_LENGTH,
  SUGGESTED_DESTINATIONS,
  validateHarvest,
  type HarvestErrors,
  type HarvestFields,
  type HarvestValues,
} from "./harvest-form";

// "donated " is the Donated chip.
function sameText(a: string, b: string) {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
}

type HarvestFormViewProps = {
  // The planting's date, which the harvest can't be before.
  plantedAt: string;
  // Photos need upload_photo. Without it the photo field is left out.
  canAddPhotos: boolean;
  submitLabel: string;
  // Gets the checked values and any photos chosen. If it rejects, the reason is shown and what was
  // entered stays.
  onSubmit: (values: HarvestValues, photos: PickedPhoto[]) => Promise<unknown>;
  onCancel?: () => void;
  initial?: HarvestFields;
};

// The form for recording a harvest: when, how much, where it went, notes, and photos. It checks
// everything before asking the server, and keeps what was entered after any error.
export function HarvestFormView({
  plantedAt,
  canAddPhotos,
  submitLabel,
  onSubmit,
  onCancel,
  initial,
}: HarvestFormViewProps) {
  const [fields, setFields] = useState<HarvestFields>(() => initial ?? emptyHarvest());
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [errors, setErrors] = useState<HarvestErrors>({});
  const submitting = useAction();

  function set(name: keyof HarvestFields) {
    return (text: string) => setFields((current) => ({ ...current, [name]: text }));
  }

  async function submit() {
    const checked = validateHarvest(fields, { plantedAt });
    if ("errors" in checked) {
      setErrors(checked.errors);
      return;
    }
    setErrors({});
    await submitting.run(() => onSubmit(checked.values, canAddPhotos ? photos : []));
  }

  return (
    <View style={styles.form}>
      <DateField
        label="Date harvested"
        value={fields.harvestedOn}
        onChangeText={set("harvestedOn")}
        error={errors.harvestedOn}
      />
      <TextField
        label="Amount"
        placeholder="e.g. 3"
        keyboardType="decimal-pad"
        maxLength={MAX_QUANTITY_LENGTH}
        value={fields.yieldQuantity}
        onChangeText={set("yieldQuantity")}
        error={errors.yieldQuantity}
      />
      <UnitField
        groups={HARVEST_UNIT_GROUPS}
        value={fields.yieldUnit}
        onChange={set("yieldUnit")}
        error={errors.yieldUnit}
      />

      <View style={styles.section}>
        <TextField
          label="Where it went"
          optional
          placeholder="e.g. Cafeteria"
          maxLength={MAX_DESTINATION_LENGTH}
          value={fields.destination}
          onChangeText={set("destination")}
          error={errors.destination}
        />
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Suggested destinations"
          style={styles.chips}
        >
          {SUGGESTED_DESTINATIONS.map((destination) => (
            <Chip
              key={destination}
              role="radio"
              label={destination}
              selected={sameText(destination, fields.destination)}
              onPress={() => set("destination")(destination)}
            />
          ))}
        </View>
      </View>

      <TextField
        label="Notes"
        optional
        multiline
        placeholder="e.g. First ripe tomatoes"
        maxLength={MAX_NOTES_LENGTH}
        value={fields.notes}
        onChangeText={set("notes")}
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
  section: { gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
