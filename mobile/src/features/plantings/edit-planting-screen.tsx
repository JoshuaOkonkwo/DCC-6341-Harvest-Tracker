import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text } from "react-native";

import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { SuccessNote } from "@/components/ui/success-note";
import { Palette } from "@/constants/palette";
import { useResource } from "@/hooks/use-resource";

import { getPlanting, updatePlanting, uploadPlantingPhoto } from "./api";
import type { PickedPhoto } from "./photo-picker";
import { PlantingFormView } from "./planting-form-view";
import { plantedOnFrom, plantingChangesFrom, type PlantingValues } from "./planting-form";
import { PlantingPhotos } from "./planting-photos";
import type { PlantingDetail } from "./types";

type EditPlantingScreenProps = { plantingId: string; photoFailed?: boolean };

// One planting's details, edited in place, and its photos. Only what changed is sent.
export function EditPlantingScreen({ plantingId, photoFailed }: EditPlantingScreenProps) {
  const router = useRouter();
  const load = useCallback(() => getPlanting(plantingId), [plantingId]);
  const loaded = useResource(load);
  // The planting as the server returned it after a save, which is newer than what was first loaded.
  const [saved, setSaved] = useState<PlantingDetail>();
  const [justSaved, setJustSaved] = useState(false);
  const [photoFailedNote, setPhotoFailedNote] = useState(Boolean(photoFailed));
  // Bumped after a save, to clear the chosen photo and show what the server now holds.
  const [formVersion, setFormVersion] = useState(0);
  const [photosVersion, setPhotosVersion] = useState(0);
  const planting = saved ?? loaded.data;

  if (loaded.error && !planting) {
    return (
      <Screen>
        <LoadFailed message={loaded.error.message} onRetry={loaded.reload} />
      </Screen>
    );
  }

  if (!planting) {
    return (
      <Screen>
        <LoadingNote label="Loading planting…" />
      </Screen>
    );
  }

  async function save(values: PlantingValues, photo: PickedPhoto | undefined) {
    setJustSaved(false);
    const changes = plantingChangesFrom(planting!, values);
    if (Object.keys(changes).length > 0) {
      setSaved(await updatePlanting(plantingId, changes));
    }
    if (photo) {
      try {
        await uploadPlantingPhoto(plantingId, photo);
      } catch (failure) {
        const reason = failure instanceof Error ? ` ${failure.message}` : "";
        throw new Error(`Your other changes are saved, but the photo wasn't added.${reason}`);
      }
      setPhotosVersion((version) => version + 1);
    }
    setPhotoFailedNote(false);
    setJustSaved(true);
    setFormVersion((version) => version + 1);
  }

  return (
    <Screen>
      {justSaved ? <SuccessNote message="Changes saved." /> : null}
      {photoFailedNote ? (
        <ErrorNote message="The planting was saved, but its photo wasn't added. Choose it again below and save." />
      ) : null}

      <Card>
        <PlantingFormView
          key={formVersion}
          initial={{
            cropName: planting.cropName,
            variety: planting.variety ?? "",
            plantedOn: plantedOnFrom(planting.plantedAt),
            initialQuantity: planting.initialQuantity,
            initialQuantityUnit: planting.initialQuantityUnit,
            notes: planting.notes ?? "",
          }}
          submitLabel="Save changes"
          onSubmit={save}
          onCancel={() => router.back()}
        />
      </Card>

      <Text style={styles.heading}>Photos</Text>
      <PlantingPhotos key={photosVersion} plantingId={plantingId} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
});
