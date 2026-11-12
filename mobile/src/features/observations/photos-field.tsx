import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { choosePhotos, takePhoto, type PickedPhoto } from "@/features/plantings/photo-picker";

type PhotosFieldProps = {
  photos: PickedPhoto[];
  onChange: (photos: PickedPhoto[]) => void;
  // The most photos allowed. Choosing stops at the limit, and the buttons go once it's reached.
  max: number;
  disabled?: boolean;
};

// Optional photos: chosen several at a time or taken one by one, previewed, each removable, and
// uploaded when the form saves. They show in the order they were added. Each one's Remove sits below
// it, never on top of the image (ui-spec.md, Photos).
export function PhotosField({ photos, onChange, max, disabled }: PhotosFieldProps) {
  const picking = useAction();
  const room = max - photos.length;

  function add(source: () => Promise<PickedPhoto[]>) {
    return picking.run(async () => {
      const picked = await source();
      if (picked.length > 0) onChange([...photos, ...picked].slice(0, max));
    });
  }

  return (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>Photos</Text>
        <Text style={styles.optional}>Optional</Text>
        <Text
          accessibilityLabel={`${photos.length} of ${max} photos`}
          style={styles.count}
        >{`${photos.length}/${max}`}</Text>
      </View>
      {photos.length > 0 ? (
        <View style={styles.grid}>
          {photos.map((photo, index) => (
            <View key={`${photo.uri}-${index}`} style={styles.tile}>
              <Image
                source={{ uri: photo.uri }}
                style={styles.thumbnail}
                contentFit="cover"
                accessibilityLabel={`Chosen photo ${index + 1}`}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove photo ${index + 1}`}
                disabled={disabled}
                hitSlop={6}
                onPress={() => onChange(photos.filter((_, i) => i !== index))}
                style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
              >
                <Text style={styles.removeLabel}>Remove</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {room > 0 ? (
        <View style={styles.buttons}>
          <View style={styles.button}>
            <Button
              label="Choose photos"
              variant="secondary"
              disabled={disabled || picking.busy}
              onPress={() => add(() => choosePhotos(room))}
            />
          </View>
          <View style={styles.button}>
            <Button
              label="Take photo"
              variant="secondary"
              disabled={disabled || picking.busy}
              onPress={() =>
                add(async () => {
                  const taken = await takePhoto();
                  return taken ? [taken] : [];
                })
              }
            />
          </View>
        </View>
      ) : null}
      {picking.error ? <ErrorNote message={picking.error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  labelRow: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  label: { color: Palette.forest, fontSize: 13, fontWeight: "600" },
  optional: { color: Palette.secondaryText, fontSize: 12 },
  count: { marginLeft: "auto", color: Palette.secondaryText, fontSize: 11 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { width: 96, gap: 4 },
  thumbnail: { width: 96, height: 96, borderRadius: 12 },
  remove: { minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 12 },
  pressed: { backgroundColor: Palette.paleGreen },
  removeLabel: { color: Palette.deepGreen, fontSize: 13, fontWeight: "600" },
  buttons: { flexDirection: "row", gap: 8 },
  button: { flex: 1 },
});
