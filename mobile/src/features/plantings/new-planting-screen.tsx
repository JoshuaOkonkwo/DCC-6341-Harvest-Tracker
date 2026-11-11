import { useRouter } from "expo-router";

import { StyleSheet, Text } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";
import { bedFlashKey, leaveFlash } from "@/hooks/use-flash";

import { createPlanting, uploadPlantingPhoto } from "./api";
import type { PickedPhoto } from "./photo-picker";
import type { PlantingValues } from "./planting-form";
import { PlantingFormView } from "./planting-form-view";

// Adds a planting to a bed, then goes back to the bed, which refreshes itself and says it was added.
// The planting is saved first, because a photo needs a planting to attach to. If only the photo
// fails, the planting's edit screen says so and lets the person try the photo again, so nothing is
// entered twice. Every planting sits in a cell of the bed's grid, so this is opened from an empty
// cell, which gives it the row and column. Opened without them (a link, say), it sends the person to
// the bed to pick a cell.
export function NewPlantingScreen({
  gardenBedId,
  row,
  column,
}: {
  gardenBedId: string;
  row?: number;
  column?: number;
}) {
  const router = useRouter();

  if (row === undefined || column === undefined) {
    return (
      <Screen>
        <Card>
          <Text style={styles.note}>
            Choose an empty square on the bed&apos;s grid to add a planting there.
          </Text>
          <Button
            label="Go to the bed"
            variant="secondary"
            onPress={() => router.replace(`/garden-beds/${gardenBedId}`)}
          />
        </Card>
      </Screen>
    );
  }

  function leave() {
    if (router.canGoBack()) router.back();
    else router.replace(`/garden-beds/${gardenBedId}`);
  }

  async function create(values: PlantingValues, photo: PickedPhoto | undefined) {
    const created = await createPlanting(gardenBedId, {
      ...values,
      gridRow: row!,
      gridColumn: column!,
    });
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
        <Text style={styles.note}>{`This planting will go in row ${row}, column ${column}.`}</Text>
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

const styles = StyleSheet.create({
  note: { color: Palette.secondaryText, fontSize: 13, lineHeight: 19 },
});
