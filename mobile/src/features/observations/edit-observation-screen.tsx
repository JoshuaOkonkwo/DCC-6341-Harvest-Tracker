import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text } from "react-native";

import { Card } from "@/components/ui/card";
import { DeleteSection } from "@/components/ui/delete-section";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { SuccessNote } from "@/components/ui/success-note";
import { Palette } from "@/constants/palette";
import { useAuth } from "@/contexts/AuthContext";
import { leaveFlash, plantingFlashKey } from "@/hooks/use-flash";
import { useResource } from "@/hooks/use-resource";
import { deletePlantingPhoto, getPlanting } from "@/features/plantings/api";
import { plantingTitle } from "@/features/plantings/format";
import { PhotoGrid } from "@/features/photos/photo-grid";

import { deleteObservation, getObservation, updateObservation } from "./api";
import {
  canChangeObservation,
  observationChangesFrom,
  observationFieldsFrom,
  type ObservationValues,
} from "./observation-form";
import { ObservationFormView } from "./observation-form-view";
import type { GrowthObservation } from "./types";

// One observation's time, notes, and measurements, edited in place, and its photos, which open full
// size, where each can be deleted by those allowed. Only what changed is sent. The observation
// itself is deleted from the bottom of the screen, after a confirmation, which goes back to the
// planting. New photos can't be
// added to an observation that's already recorded. Changing it takes edit_planting, or having
// recorded it while still able to add observations; the planting says which the person has, and the
// API refuses everyone else anyway.
export function EditObservationScreen({ observationId }: { observationId: string }) {
  const router = useRouter();
  const { session } = useAuth();
  const userId = session?.user.id;
  const load = useCallback(async () => {
    const observation = await getObservation(observationId);
    return { observation, planting: await getPlanting(observation.plantingId) };
  }, [observationId]);
  const loaded = useResource(load);
  // The observation as the server returned it after a save, newer than what was first loaded.
  const [saved, setSaved] = useState<GrowthObservation>();
  const [justSaved, setJustSaved] = useState(false);
  // Bumped after a save, so the form shows what the server now holds.
  const [formVersion, setFormVersion] = useState(0);

  if (loaded.error && !loaded.data) {
    return (
      <Screen>
        <LoadFailed message={loaded.error.message} onRetry={loaded.reload} />
      </Screen>
    );
  }
  if (!loaded.data) {
    return (
      <Screen>
        <LoadingNote label="Loading observation…" />
      </Screen>
    );
  }

  const { planting } = loaded.data;
  const observation = saved ?? loaded.data.observation;

  function leave() {
    if (router.canGoBack()) router.back();
    else router.replace(`/plantings/${planting.id}`);
  }

  if (!canChangeObservation(observation, planting.capabilities, userId)) {
    return (
      <Screen>
        <Card>
          <Text style={styles.note}>
            You don&apos;t have permission to change this observation.
          </Text>
        </Card>
      </Screen>
    );
  }

  async function save(values: ObservationValues) {
    setJustSaved(false);
    const changes = observationChangesFrom(observation, values);
    if (Object.keys(changes).length > 0) {
      setSaved(await updateObservation(observationId, changes));
    }
    setJustSaved(true);
    setFormVersion((version) => version + 1);
  }

  // The full-size view shows why, if deleting fails.
  async function removePhoto(photoId: string) {
    await deletePlantingPhoto(photoId);
    setSaved({
      ...observation,
      photos: observation.photos.filter((photo) => photo.id !== photoId),
    });
  }

  // The same rule as a planting's photos: edit_planting, or having added it.
  const canDeletePhoto = (photo: GrowthObservation["photos"][number]) =>
    planting.capabilities.includes("edit_planting") ||
    (userId !== undefined && photo.uploadedByUserId === userId);

  return (
    <Screen>
      {justSaved ? <SuccessNote message="Changes saved." /> : null}

      <Card>
        <Text accessibilityRole="header" style={styles.title}>
          {plantingTitle(planting)}
        </Text>
        <ObservationFormView
          key={formVersion}
          plantedAt={planting.plantedAt}
          canAddPhotos={false}
          initial={observationFieldsFrom(observation)}
          existingPhotoCount={observation.photos.length}
          submitLabel="Save changes"
          onSubmit={save}
          onCancel={leave}
        />
      </Card>

      {observation.photos.length > 0 ? <SectionHeader title="Photos" /> : null}
      <PhotoGrid
        photos={observation.photos}
        label={(index) => `Observation photo ${index + 1}`}
        deleting={{ canDelete: canDeletePhoto, onDelete: (photo) => removePhoto(photo.id) }}
      />

      <DeleteSection
        label="Delete observation"
        question="Delete this observation? This also deletes its measurements and photos, and it can't be undone."
        onDelete={async () => {
          await deleteObservation(observationId);
          leaveFlash(plantingFlashKey(planting.id), "Observation deleted.");
          leave();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: Palette.forest, fontSize: 18, fontWeight: "500" },
  note: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
