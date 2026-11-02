import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";

import { choosePhoto, takePhoto, type PickedPhoto } from "./photo-picker";

type PhotoFieldProps = {
  photo: PickedPhoto | undefined;
  onChange: (photo: PickedPhoto | undefined) => void;
  disabled?: boolean;
};

// An optional photo for a planting: chosen or taken, previewed, and uploaded when the form saves.
export function PhotoField({ photo, onChange, disabled }: PhotoFieldProps) {
  const picking = useAction();

  function pick(source: () => Promise<PickedPhoto | undefined>) {
    return picking.run(async () => {
      const picked = await source();
      if (picked) onChange(picked);
    });
  }

  return (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>Photo</Text>
        <Text style={styles.optional}>Optional</Text>
      </View>
      {photo ? (
        <>
          <Image
            source={{ uri: photo.uri }}
            style={styles.preview}
            contentFit="cover"
            accessibilityLabel="Chosen photo"
          />
          <Button
            label="Remove photo"
            variant="secondary"
            disabled={disabled}
            onPress={() => onChange(undefined)}
          />
        </>
      ) : (
        <>
          <Button
            label="Choose photo"
            variant="secondary"
            disabled={disabled || picking.busy}
            onPress={() => pick(choosePhoto)}
          />
          <Button
            label="Take photo"
            variant="secondary"
            disabled={disabled || picking.busy}
            onPress={() => pick(takePhoto)}
          />
        </>
      )}
      {picking.error ? <ErrorNote message={picking.error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  labelRow: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  label: { color: Palette.forest, fontSize: 13, fontWeight: "600" },
  optional: { color: Palette.secondaryText, fontSize: 12 },
  preview: { width: "100%", aspectRatio: 4 / 3, borderRadius: 14 },
});
