import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { TextField } from "@/components/ui/text-field";
import { useAction } from "@/hooks/use-action";

import { PhotoField } from "./photo-field";
import type { PickedPhoto } from "./photo-picker";
import {
  validatePlanting,
  type PlantingFieldErrors,
  type PlantingFields,
  type PlantingValues,
} from "./planting-form";

const EMPTY: PlantingFields = {
  cropName: "",
  variety: "",
  plantedOn: "",
  initialQuantity: "",
  initialQuantityUnit: "",
  notes: "",
};

type PlantingFormViewProps = {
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
  initial = EMPTY,
  submitLabel,
  onSubmit,
  onCancel,
}: PlantingFormViewProps) {
  const [fields, setFields] = useState(initial);
  const [photo, setPhoto] = useState<PickedPhoto>();
  const [errors, setErrors] = useState<PlantingFieldErrors>({});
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
      <TextField label="Crop" placeholder="Tomato" {...fieldProps("cropName")} />
      <TextField label="Variety" optional placeholder="Roma" {...fieldProps("variety")} />
      <TextField
        label="Date planted"
        placeholder="YYYY-MM-DD"
        helper="For example, 2026-03-15"
        {...fieldProps("plantedOn")}
      />
      <TextField
        label="Quantity"
        placeholder="6"
        keyboardType="decimal-pad"
        {...fieldProps("initialQuantity")}
      />
      <TextField label="Unit" placeholder="plants" {...fieldProps("initialQuantityUnit")} />
      <TextField label="Notes" optional multiline {...fieldProps("notes")} />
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
