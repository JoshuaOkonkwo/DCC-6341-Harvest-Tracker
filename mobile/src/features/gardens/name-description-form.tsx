import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { TextField } from "@/components/ui/text-field";
import { useAction } from "@/hooks/use-action";

import {
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  validateNameAndDescription,
  type NameAndDescription,
  type Noun,
} from "./garden-form";

type NameDescriptionFormProps = {
  // What is being named, for the wording of its error messages.
  noun: Noun;
  initialName?: string;
  initialDescription?: string;
  submitLabel: string;
  // Gets the trimmed name, and the description unless it is empty. If it rejects, the reason is
  // shown and what was typed stays.
  onSubmit: (values: NameAndDescription) => Promise<unknown>;
  onCancel?: () => void;
};

// The form for a garden or a bed: a name and an optional description. It checks them before
// asking the server, and keeps what was typed after any error.
export function NameDescriptionForm({
  noun,
  initialName = "",
  initialDescription = "",
  submitLabel,
  onSubmit,
  onCancel,
}: NameDescriptionFormProps) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [errors, setErrors] = useState<{ name?: string; description?: string }>({});
  const submitting = useAction();

  async function submit() {
    const checked = validateNameAndDescription({ name, description }, noun);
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
      />
      <TextField
        label="Description"
        optional
        multiline
        maxLength={MAX_DESCRIPTION_LENGTH}
        value={description}
        onChangeText={setDescription}
        error={errors.description}
      />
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
