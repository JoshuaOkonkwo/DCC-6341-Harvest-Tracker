import { useRouter } from "expo-router";
import { useCallback, useRef } from "react";
import { StyleSheet, Text } from "react-native";

import { Card } from "@/components/ui/card";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";
import { leaveFlash, plantingFlashKey } from "@/hooks/use-flash";
import { useResource } from "@/hooks/use-resource";
import { getPlanting, sendPhotoFile } from "@/features/plantings/api";
import { plantingTitle } from "@/features/plantings/format";
import type { PickedPhoto } from "@/features/plantings/photo-picker";

import { createHarvest } from "./api";
import type { HarvestValues } from "./harvest-form";
import { HarvestFormView } from "./harvest-form-view";

// Records a harvest of a planting, then goes back to the planting, which lists it and says it was
// recorded. Recording takes add_harvest, and including photos takes upload_photo too; the planting
// says which the person has. A finished planting can still be harvested. Photos are sent first,
// then the harvest is saved with them in one request, so it's saved whole or not at all. A photo
// already sent isn't sent again if saving is retried.
export function NewHarvestScreen({ plantingId }: { plantingId: string }) {
  const router = useRouter();
  const load = useCallback(() => getPlanting(plantingId), [plantingId]);
  const planting = useResource(load);
  // Photos sent in an earlier try, by the picked file, with the id the API gave each.
  const sent = useRef(new Map<PickedPhoto, string>());

  if (planting.error && !planting.data) {
    return (
      <Screen>
        <LoadFailed message={planting.error.message} onRetry={planting.reload} />
      </Screen>
    );
  }
  if (!planting.data) {
    return (
      <Screen>
        <LoadingNote label="Loading planting…" />
      </Screen>
    );
  }

  const shown = planting.data;

  function leave() {
    if (router.canGoBack()) router.back();
    else router.replace(`/plantings/${plantingId}`);
  }

  if (!shown.capabilities.includes("add_harvest")) {
    return (
      <Screen>
        <Card>
          <Text style={styles.note}>
            You don&apos;t have permission to record harvests for this planting.
          </Text>
        </Card>
      </Screen>
    );
  }

  async function save(values: HarvestValues, photos: PickedPhoto[]) {
    const storedFileIds: string[] = [];
    for (const photo of photos) {
      let storedFileId = sent.current.get(photo);
      if (!storedFileId) {
        storedFileId = await sendPhotoFile(plantingId, photo);
        sent.current.set(photo, storedFileId);
      }
      storedFileIds.push(storedFileId);
    }
    await createHarvest(plantingId, values, storedFileIds);
    leaveFlash(plantingFlashKey(plantingId), "Harvest recorded.");
    leave();
  }

  return (
    <Screen>
      <Card>
        <Text accessibilityRole="header" style={styles.title}>
          {plantingTitle(shown)}
        </Text>
        <HarvestFormView
          plantedAt={shown.plantedAt}
          canAddPhotos={shown.capabilities.includes("upload_photo")}
          submitLabel="Save harvest"
          onSubmit={save}
          onCancel={leave}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: Palette.forest, fontSize: 18, fontWeight: "500" },
  note: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
