import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { ErrorNote } from "@/components/ui/error-note";
import { TextField, type TextFieldInput } from "@/components/ui/text-field";
import { useAction } from "@/hooks/use-action";

import { CropField } from "./crop-field";
import { PhotoField } from "./photo-field";
import type { PickedPhoto } from "./photo-picker";
import {
  MAX_CROP_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_QUANTITY_LENGTH,
  MAX_VARIETY_LENGTH,
  validatePlanting,
  type PlantingFieldErrors,
  type PlantingFields,
  type PlantingValues,
} from "./planting-form";
import { UnitField } from "./unit-field";

const EMPTY: PlantingFields = {
  cropName: "",
  variety: "",
  plantedOn: "",
  initialQuantity: "",
  initialQuantityUnit: "",
  notes: "",
};

type PlantingFormViewProps = {
  // The bed the planting is in, so the unit picker can suggest units already used in its garden.
  gardenBedId: string;
  initial?: PlantingFields;
  submitLabel: string;
  // Gets the checked values and any photo chosen. If it rejects, the reason is shown and what was
  // typed stays.
  onSubmit: (values: PlantingValues, photo: PickedPhoto | undefined) => Promise<unknown>;
  onCancel?: () => void;
};

// The form for creating or editing a planting. It checks the fields before asking the server, and
// keeps what was typed after any error.
export function PlantingFormView({
  gardenBedId,
  initial = EMPTY,
  submitLabel,
  onSubmit,
  onCancel,
}: PlantingFormViewProps) {
  const [fields, setFields] = useState(initial);
  const [photo, setPhoto] = useState<PickedPhoto>();
  const [errors, setErrors] = useState<PlantingFieldErrors>({});
  const varietyInput = useRef<TextFieldInput>(null);
  const submitting = useAction();

  function fieldProps(name: keyof PlantingFields) {
    return {
      value: fields[name],
      onChangeText: (text: string) => setFields((current) => ({ ...current, [name]: text })),
      error: errors[name],
    };
  }

  async function submit() {
    const checked = validatePlanting(fields);
    if ("errors" in checked) {
      setErrors(checked.errors);
      return;
    }
    setErrors({});
    await submitting.run(() => onSubmit(checked.values, photo));
  }

  return (
    <View style={styles.form}>
      <CropField
        maxLength={MAX_CROP_LENGTH}
        {...fieldProps("cropName")}
        onNext={() => varietyInput.current?.focus()}
      />
      <TextField
        ref={varietyInput}
        label="Variety"
        optional
        placeholder="e.g. Cherokee Purple"
        maxLength={MAX_VARIETY_LENGTH}
        {...fieldProps("variety")}
      />
      <DateField label="Date planted" {...fieldProps("plantedOn")} />
      <TextField
        label="Quantity"
        placeholder="e.g. 30"
        keyboardType="decimal-pad"
        maxLength={MAX_QUANTITY_LENGTH}
        {...fieldProps("initialQuantity")}
      />
      <UnitField
        gardenBedId={gardenBedId}
        value={fields.initialQuantityUnit}
        onChange={(unit) => setFields((current) => ({ ...current, initialQuantityUnit: unit }))}
        error={errors.initialQuantityUnit}
      />
      <TextField
        label="Notes"
        optional
        multiline
        maxLength={MAX_NOTES_LENGTH}
        {...fieldProps("notes")}
      />
      <PhotoField photo={photo} onChange={setPhoto} disabled={submitting.busy} />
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
});
