import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ColorPicker } from "@/components/ui/color-picker";
import { ErrorNote } from "@/components/ui/error-note";
import { TextField, type TextFieldInput } from "@/components/ui/text-field";
import { useAction } from "@/hooks/use-action";

import type { NewClassroom } from "./api";
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  MAX_SECTION_LENGTH,
  validateClassroom,
} from "./classroom-form";
import { knownColor, type CardColor } from "@/constants/card-colors";

type ClassroomFormProps = {
  initial?: {
    name: string;
    sectionLabel: string | null;
    description: string | null;
    color: string;
  };
  submitLabel: string;
  // Gets the checked values. If it rejects, the reason is shown and what was typed stays.
  onSubmit: (values: NewClassroom) => Promise<unknown>;
  onCancel?: () => void;
};

type Errors = { name?: string; sectionLabel?: string; description?: string };

// A class's name, section, description, and card colour. It checks them before asking the server,
// and keeps what was typed after any error.
export function ClassroomForm({ initial, submitLabel, onSubmit, onCancel }: ClassroomFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [sectionLabel, setSectionLabel] = useState(initial?.sectionLabel ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [color, setColor] = useState<CardColor>(knownColor(initial?.color));
  const [errors, setErrors] = useState<Errors>({});
  const submitting = useAction();
  const sectionInput = useRef<TextFieldInput>(null);
  const descriptionInput = useRef<TextFieldInput>(null);

  async function submit() {
    const checked = validateClassroom({ name, sectionLabel, description, color });
    if ("errors" in checked) {
      setErrors(checked.errors);
      return;
    }
    setErrors({});
    await submitting.run(() => onSubmit(checked.values));
  }

  return (
    <View style={styles.form}>
      <TextField
        label="Name"
        maxLength={MAX_NAME_LENGTH}
        value={name}
        onChangeText={setName}
        error={errors.name}
        onNext={() => sectionInput.current?.focus()}
      />
      <TextField
        ref={sectionInput}
        label="Section"
        optional
        placeholder="e.g. Period 2"
        maxLength={MAX_SECTION_LENGTH}
        value={sectionLabel}
        onChangeText={setSectionLabel}
        error={errors.sectionLabel}
        onNext={() => descriptionInput.current?.focus()}
      />
      <TextField
        ref={descriptionInput}
        label="Description"
        optional
        multiline
        maxLength={MAX_DESCRIPTION_LENGTH}
        value={description}
        onChangeText={setDescription}
        error={errors.description}
      />
      <ColorPicker label="Card colour" value={color} onChange={setColor} />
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
