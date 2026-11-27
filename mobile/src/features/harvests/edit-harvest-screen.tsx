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

import { deleteHarvest, getHarvest, updateHarvest } from "./api";
import {
  canChangeHarvest,
  harvestChangesFrom,
  harvestFieldsFrom,
  type HarvestValues,
} from "./harvest-form";
import { HarvestFormView } from "./harvest-form-view";
import type { Harvest } from "./types";

// One harvest's details, edited in place, and its photos, which open full size, where each can be
// deleted by those allowed. Only what changed is sent. The harvest itself is deleted from the
// bottom of the screen, after a confirmation, which goes back to the planting.
// New photos can't be added to a harvest that's already recorded. Changing it takes edit_planting,
// or having recorded it while still able to record harvests; the planting says which the person has,
// and the API refuses everyone else anyway.
export function EditHarvestScreen({ harvestId }: { harvestId: string }) {
  const router = useRouter();
  const { session } = useAuth();
  const userId = session?.user.id;
  const load = useCallback(async () => {
    const harvest = await getHarvest(harvestId);
    return { harvest, planting: await getPlanting(harvest.plantingId) };
  }, [harvestId]);
  const loaded = useResource(load);
  // The harvest as the server returned it after a save, which is newer than what was first loaded.
  const [saved, setSaved] = useState<Harvest>();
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
        <LoadingNote label="Loading harvest…" />
      </Screen>
    );
  }

  const { planting } = loaded.data;
  const harvest = saved ?? loaded.data.harvest;

  function leave() {
    if (router.canGoBack()) router.back();
    else router.replace(`/plantings/${planting.id}`);
  }

  if (!canChangeHarvest(harvest, planting.capabilities, userId)) {
    return (
      <Screen>
        <Card>
          <Text style={styles.note}>You don&apos;t have permission to change this harvest.</Text>
        </Card>
      </Screen>
    );
  }

  async function save(values: HarvestValues) {
    setJustSaved(false);
    const changes = harvestChangesFrom(harvest, values);
    if (Object.keys(changes).length > 0) setSaved(await updateHarvest(harvestId, changes));
    setJustSaved(true);
    setFormVersion((version) => version + 1);
  }

  // The full-size view shows why, if deleting fails.
  async function removePhoto(photoId: string) {
    await deletePlantingPhoto(photoId);
    setSaved({ ...harvest, photos: harvest.photos.filter((photo) => photo.id !== photoId) });
  }

  // The same rule as a planting's photos: edit_planting, or having added it.
  const canDeletePhoto = (photo: Harvest["photos"][number]) =>
    planting.capabilities.includes("edit_planting") ||
    (userId !== undefined && photo.uploadedByUserId === userId);

  return (
    <Screen>
      {justSaved ? <SuccessNote message="Changes saved." /> : null}

      <Card>
        <Text accessibilityRole="header" style={styles.title}>
          {plantingTitle(planting)}
        </Text>
        <HarvestFormView
          key={formVersion}
          plantedAt={planting.plantedAt}
          canAddPhotos={false}
          initial={harvestFieldsFrom(harvest)}
          submitLabel="Save changes"
          onSubmit={save}
          onCancel={leave}
        />
      </Card>

      {harvest.photos.length > 0 ? <SectionHeader title="Photos" /> : null}
      <PhotoGrid
        photos={harvest.photos}
        label={(index) => `Harvest photo ${index + 1}`}
        deleting={{ canDelete: canDeletePhoto, onDelete: (photo) => removePhoto(photo.id) }}
      />

      <DeleteSection
        label="Delete harvest"
        question="Delete this harvest? This also deletes its photos, and it can't be undone."
        onDelete={async () => {
          await deleteHarvest(harvestId);
          leaveFlash(plantingFlashKey(planting.id), "Harvest deleted.");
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
