import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { TextField, type TextFieldInput } from "@/components/ui/text-field";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";

import type { NewClassroom } from "./api";
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  MAX_SECTION_LENGTH,
  validateClassroom,
} from "./classroom-form";
import { CLASSROOM_COLORS, COLOR_KEYS, type ClassroomColor } from "./colors";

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

function knownColor(key: string | undefined): ClassroomColor {
  return key && key in CLASSROOM_COLORS ? (key as ClassroomColor) : "green";
}

// A class's name, section, description, and card colour. It checks them before asking the server,
// and keeps what was typed after any error.
export function ClassroomForm({ initial, submitLabel, onSubmit, onCancel }: ClassroomFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [sectionLabel, setSectionLabel] = useState(initial?.sectionLabel ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [color, setColor] = useState<ClassroomColor>(knownColor(initial?.color));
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
        placeholder="Biology"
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
        placeholder="Period 2"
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
      <View style={styles.colors}>
        <Text style={styles.label}>Card colour</Text>
        <View accessibilityRole="radiogroup" style={styles.swatches}>
          {COLOR_KEYS.map((key) => {
            const selected = key === color;
            return (
              <Pressable
                key={key}
                accessibilityRole="radio"
                accessibilityLabel={CLASSROOM_COLORS[key].label}
                accessibilityState={{ selected }}
                hitSlop={4}
                onPress={() => setColor(key)}
                style={[
                  styles.swatch,
                  { backgroundColor: CLASSROOM_COLORS[key].color },
                  selected && styles.selected,
                ]}
              >
                {selected ? <Text style={styles.check}>✓</Text> : null}
              </Pressable>
            );
          })}
        </View>
      </View>
      {submitting.error ? <ErrorNote message={submitting.error} /> : null}
      <Button label={submitLabel} loading={submitting.busy} onPress={submit} />
      {onCancel ? (
        <Button label="Cancel" variant="secondary" disabled={submitting.busy} onPress={onCancel} />
      ) : null}
    </View>
  );
}

const SWATCH = 40;

const styles = StyleSheet.create({
  form: { gap: 16 },
  colors: { gap: 8 },
  label: { color: Palette.forest, fontSize: 13, fontWeight: "600" },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  swatch: {
    width: SWATCH,
    height: SWATCH,
    borderRadius: SWATCH / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  selected: { borderWidth: 3, borderColor: Palette.forest },
  check: { color: Palette.white, fontSize: 16, fontWeight: "700" },
});
