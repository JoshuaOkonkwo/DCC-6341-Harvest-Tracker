import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { SuccessNote } from "@/components/ui/success-note";
import { Palette } from "@/constants/palette";
import { useAuth } from "@/contexts/AuthContext";
import { useAction } from "@/hooks/use-action";
import { useResource } from "@/hooks/use-resource";
import { deletePlantingPhoto, getPlanting } from "@/features/plantings/api";
import { plantingTitle } from "@/features/plantings/format";

import { getHarvest, updateHarvest } from "./api";
import {
  canChangeHarvest,
  harvestChangesFrom,
  harvestFieldsFrom,
  type HarvestValues,
} from "./harvest-form";
import { HarvestFormView } from "./harvest-form-view";
import type { Harvest } from "./types";

// One harvest's details, edited in place, and its photos, each removable. Only what changed is sent.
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
  const removing = useAction();
  const [confirmingPhoto, setConfirmingPhoto] = useState<string>();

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

  async function removePhoto(photoId: string) {
    if (await removing.run(() => deletePlantingPhoto(photoId))) {
      setConfirmingPhoto(undefined);
      setSaved({ ...harvest, photos: harvest.photos.filter((photo) => photo.id !== photoId) });
    }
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
      {harvest.photos.map((photo, index) => (
        <Card key={photo.id}>
          {photo.url ? (
            <Image
              source={{ uri: photo.url }}
              style={styles.image}
              contentFit="cover"
              accessibilityLabel={photo.caption ?? `Harvest photo ${index + 1}`}
            />
          ) : (
            <Text style={styles.note}>This photo isn&apos;t available right now.</Text>
          )}
          {photo.caption ? <Text style={styles.note}>{photo.caption}</Text> : null}
          {!canDeletePhoto(photo) ? null : confirmingPhoto === photo.id ? (
            <>
              <ConfirmPanel
                question="Delete this photo? This can't be undone."
                confirmLabel="Yes, delete"
                confirmAccessibilityLabel={`Yes, delete photo ${index + 1}`}
                cancelAccessibilityLabel={`Cancel deleting photo ${index + 1}`}
                busy={removing.busy}
                onConfirm={() => removePhoto(photo.id)}
                onCancel={() => setConfirmingPhoto(undefined)}
              />
              {removing.error ? <ErrorNote message={removing.error} /> : null}
            </>
          ) : (
            <Button
              label="Delete photo"
              accessibilityLabel={`Delete photo ${index + 1}`}
              variant="destructive"
              onPress={() => {
                removing.clearError();
                setConfirmingPhoto(photo.id);
              }}
            />
          )}
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: Palette.forest, fontSize: 18, fontWeight: "500" },
  note: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  image: { width: "100%", aspectRatio: 4 / 3, borderRadius: 14 },
});
