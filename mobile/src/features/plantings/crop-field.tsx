import { StyleSheet, View } from "react-native";

import { Chip } from "@/components/ui/chip";
import { TextField } from "@/components/ui/text-field";

import { cropSuggestions } from "./crops";

type CropFieldProps = {
  value: string;
  onChangeText: (text: string) => void;
  error?: string;
  maxLength?: number;
  // Moves on to the next field when Return (Next) is pressed.
  onNext?: () => void;
};

// The crop, typed freely, with common crops suggested under it as it's typed. Tapping a
// suggestion fills the field.
export function CropField({ value, onChangeText, error, maxLength, onNext }: CropFieldProps) {
  const suggestions = cropSuggestions(value);

  return (
    <View style={styles.field}>
      <TextField
        label="Crop"
        placeholder="e.g. Tomato"
        autoCapitalize="sentences"
        maxLength={maxLength}
        value={value}
        onChangeText={onChangeText}
        error={error}
        onNext={onNext}
      />
      {suggestions.length > 0 ? (
        <View style={styles.suggestions}>
          {suggestions.map((crop) => (
            <Chip
              key={crop}
              label={crop}
              accessibilityLabel={`Use ${crop}`}
              onPress={() => onChangeText(crop)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  suggestions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
