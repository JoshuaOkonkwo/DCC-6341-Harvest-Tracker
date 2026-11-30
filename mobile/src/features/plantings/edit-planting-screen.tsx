import { useRouter } from "expo-router";
import { useCallback, useState } from "react";

import { Card } from "@/components/ui/card";
import { DeleteSection } from "@/components/ui/delete-section";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { showToast } from "@/components/ui/toast";
import { bedFlashKey, leaveFlash } from "@/hooks/use-flash";
import { useResource } from "@/hooks/use-resource";

import { deletePlanting, getPlanting, updatePlanting, uploadPlantingPhoto } from "./api";
import { plantingTitle } from "./format";
import type { PickedPhoto } from "./photo-picker";
import { PlantingFormView } from "./planting-form-view";
import { plantedOnFrom, plantingChangesFrom, type PlantingValues } from "./planting-form";
import { PlantingPhotos } from "./planting-photos";
import type { PlantingDetail } from "./types";

type EditPlantingScreenProps = { plantingId: string; photoFailed?: boolean };

// One planting's details and its photos, and, at the bottom, deleting it. Only what changed is sent. Saving goes back to the planting
// and says the changes are saved in a toast, seen however far down it is scrolled; a failure stays
// here, with the reason.
export function EditPlantingScreen({ plantingId, photoFailed }: EditPlantingScreenProps) {
  const router = useRouter();
  const load = useCallback(() => getPlanting(plantingId), [plantingId]);
  const loaded = useResource(load);
  // The planting as the server returned it after a save whose photo then failed, so trying again
  // doesn't send the same changes twice.
  const [saved, setSaved] = useState<PlantingDetail>();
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

  // Opened in place of the new planting screen after its photo failed, there is no planting
  // underneath to go back to, so it is opened instead.
  function leave() {
    if (!photoFailed && router.canGoBack()) router.back();
    else router.replace(`/plantings/${plantingId}`);
  }

  async function save(values: PlantingValues, photo: PickedPhoto | undefined) {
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
    }
    showToast("Changes saved.");
    leave();
  }

  return (
    <Screen>
      {photoFailed ? (
        <ErrorNote message="The planting was saved, but its photo wasn't added. Choose it again below and save." />
      ) : null}

      <Card>
        <PlantingFormView
          gardenBedId={planting.gardenBedId}
          initial={{
            cropName: planting.cropName,
            variety: planting.variety ?? "",
            cropCategory: planting.cropCategory,
            plantingMethod: planting.plantingMethod,
            plantedOn: plantedOnFrom(planting.plantedAt),
            initialQuantity: planting.initialQuantity,
            initialQuantityUnit: planting.initialQuantityUnit,
            notes: planting.notes ?? "",
          }}
          submitLabel="Save changes"
          onSubmit={save}
          onCancel={leave}
        />
      </Card>

      <SectionHeader title="Photos" />
      <PlantingPhotos plantingId={plantingId} />

      {planting.capabilities.includes("edit_planting") ? (
        <DeleteSection
          label="Delete planting"
          question={`Delete ${plantingTitle(planting)}? This also deletes its harvests, observations, and photos, and it can't be undone.`}
          onDelete={async () => {
            await deletePlanting(plantingId);
            leaveFlash(bedFlashKey(planting.gardenBedId), "Planting deleted.");
            // Past the planting's own page, which is gone now, to its bed; opened without the bed
            // underneath (a link), the bed opens instead.
            router.dismissTo(`/garden-beds/${planting.gardenBedId}`);
          }}
        />
      ) : null}
    </Screen>
  );
}
