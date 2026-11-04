import { useRouter } from "expo-router";

import { Card } from "@/components/ui/card";
import { Screen } from "@/components/ui/screen";
import { bedFlashKey, leaveFlash } from "@/hooks/use-flash";

import { createPlanting, uploadPlantingPhoto } from "./api";
import type { PickedPhoto } from "./photo-picker";
import type { PlantingValues } from "./planting-form";
import { PlantingFormView } from "./planting-form-view";

// Adds a planting to a bed, then goes back to the bed, which refreshes itself and says it was added.
// The planting is saved first, because a photo needs a planting to attach to. If only the photo
// fails, the planting's edit screen says so and lets the person try the photo again, so nothing is
// entered twice.
export function NewPlantingScreen({ gardenBedId }: { gardenBedId: string }) {
  const router = useRouter();

  function leave() {
    if (router.canGoBack()) router.back();
    else router.replace(`/garden-beds/${gardenBedId}`);
  }

  async function create(values: PlantingValues, photo: PickedPhoto | undefined) {
    const created = await createPlanting(gardenBedId, values);
    if (photo) {
      try {
        await uploadPlantingPhoto(created.id, photo);
      } catch {
        router.replace(`/plantings/${created.id}/edit?photoFailed=1`);
        return;
      }
    }
    leaveFlash(bedFlashKey(gardenBedId), "Planting added.");
    leave();
  }

  return (
    <Screen>
      <Card>
        <PlantingFormView
          gardenBedId={gardenBedId}
          submitLabel="Add planting"
          onSubmit={create}
          onCancel={leave}
        />
      </Card>
    </Screen>
  );
}
