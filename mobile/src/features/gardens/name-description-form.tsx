import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { TextField, type TextFieldInput } from "@/components/ui/text-field";
import { Toggle } from "@/components/ui/toggle";
import { ColorPicker } from "@/components/ui/color-picker";
import type { CardColor } from "@/constants/card-colors";
import { useAction } from "@/hooks/use-action";

import {
  MAX_DESCRIPTION_LENGTH,
  MAX_GRID_SIZE,
  MAX_NAME_LENGTH,
  validateGridSize,
  validateNameAndDescription,
  type GridSize,
  type NameAndDescription,
  type Noun,
} from "./garden-form";

// What a form hands on: the name and description, and the size of the grid and whether it's public
// when it asked for them.
export type FormValues = NameAndDescription &
  Partial<GridSize> & { isPublic?: boolean; color?: CardColor };

type NameDescriptionFormProps = {
  // What is being named, for the wording of its error messages.
  noun: Noun;
  initialName?: string;
  initialDescription?: string;
  // Gives the form rows and columns fields, starting from this size. Only a bed has a grid.
  gridSize?: { rows: number; columns: number };
  // Gives the form a Public switch, starting from this. Only a garden can be public.
  initialPublic?: boolean;
  // Gives the form a colour choice, starting from this. Only a garden has a colour.
  initialColor?: CardColor;
  submitLabel: string;
  // Gets the trimmed name, the description unless it is empty, and the grid size when the form has
  // one. If it rejects, the reason is shown and what was typed stays.
  onSubmit: (values: FormValues) => Promise<unknown>;
  onCancel?: () => void;
};

type Errors = { name?: string; description?: string; rows?: string; columns?: string };

// The form for a garden or a bed: a name and an optional description, and for a garden the size of
// its grid. It checks them before asking the server, and keeps what was typed after any error.
export function NameDescriptionForm({
  noun,
  initialName = "",
  initialDescription = "",
  gridSize,
  initialPublic,
  initialColor,
  submitLabel,
  onSubmit,
  onCancel,
}: NameDescriptionFormProps) {
  const [color, setColor] = useState(initialColor);
  const [isPublic, setIsPublic] = useState(initialPublic ?? false);
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [rows, setRows] = useState(String(gridSize?.rows ?? ""));
  const [columns, setColumns] = useState(String(gridSize?.columns ?? ""));
  const [errors, setErrors] = useState<Errors>({});
  const submitting = useAction();
  const descriptionInput = useRef<TextFieldInput>(null);
  const columnsInput = useRef<TextFieldInput>(null);

  async function submit() {
    const checked = validateNameAndDescription({ name, description }, noun);
    const size = gridSize ? validateGridSize({ rows, columns }) : undefined;
    const found: Errors = {
      ...("errors" in checked ? checked.errors : {}),
      ...(size && "errors" in size ? size.errors : {}),
    };
    if ("errors" in checked || (size && "errors" in size)) {
      setErrors(found);
      return;
    }
    setErrors({});
    const values: FormValues = {
      ...checked.values,
      ...(size && "values" in size && size.values),
      ...(initialPublic === undefined ? {} : { isPublic }),
      ...(color === undefined ? {} : { color }),
    };
    await submitting.run(() => onSubmit(values));
  }

  return (
    <View style={styles.form}>
      <TextField
        label="Name"
        maxLength={MAX_NAME_LENGTH}
        value={name}
        onChangeText={setName}
        error={errors.name}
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
      {gridSize ? (
        <View style={styles.size}>
          <View style={styles.sizeField}>
            <TextField
              label="Rows"
              helper={`From 1 to ${MAX_GRID_SIZE}`}
              keyboardType="number-pad"
              maxLength={2}
              value={rows}
              onChangeText={setRows}
              error={errors.rows}
              onNext={() => columnsInput.current?.focus()}
            />
          </View>
          <View style={styles.sizeField}>
            <TextField
              ref={columnsInput}
              label="Columns"
              helper={`From 1 to ${MAX_GRID_SIZE}`}
              keyboardType="number-pad"
              maxLength={2}
              value={columns}
              onChangeText={setColumns}
              error={errors.columns}
            />
          </View>
        </View>
      ) : null}
      {color === undefined ? null : (
        <ColorPicker label="Colour" value={color} onChange={setColor} />
      )}
      {initialPublic === undefined ? null : (
        <Toggle
          label="Public"
          description="Anyone signed in can view it with its link or QR code. Only people with access can change it."
          value={isPublic}
          onChange={setIsPublic}
        />
      )}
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
  size: { flexDirection: "row", gap: 12 },
  sizeField: { flex: 1 },
});
