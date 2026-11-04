import { StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { useAction } from "@/hooks/use-action";

import { uploadPlantingPhoto } from "./api";
import { choosePhoto, takePhoto, type PickedPhoto } from "./photo-picker";

type AddPhotoProps = { plantingId: string; onAdded: () => void };

// Adds a photo to a saved planting straight away: chosen or taken, then uploaded. For anyone with
// upload_photo, which includes people who can't edit the planting itself (Contributors). Closing the
// picker without choosing does nothing.
export function AddPhoto({ plantingId, onAdded }: AddPhotoProps) {
  const adding = useAction();

  async function add(source: () => Promise<PickedPhoto | undefined>) {
    let uploaded = false;
    await adding.run(async () => {
      const photo = await source();
      if (!photo) return;
      await uploadPlantingPhoto(plantingId, photo);
      uploaded = true;
    });
    if (uploaded) onAdded();
  }

  return (
    <View style={styles.group}>
      <View style={styles.buttons}>
        <View style={styles.button}>
          <Button
            label="Choose photo"
            variant="secondary"
            loading={adding.busy}
            onPress={() => add(choosePhoto)}
          />
        </View>
        <View style={styles.button}>
          <Button
            label="Take photo"
            variant="secondary"
            disabled={adding.busy}
            onPress={() => add(takePhoto)}
          />
        </View>
      </View>
      {adding.error ? <ErrorNote message={adding.error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  buttons: { flexDirection: "row", gap: 8 },
  button: { flex: 1 },
});
