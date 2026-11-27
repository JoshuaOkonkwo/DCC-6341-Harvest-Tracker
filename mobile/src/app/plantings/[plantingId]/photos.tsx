import { Stack, useLocalSearchParams } from "expo-router";

import { PlantingPhotosScreen } from "@/features/plantings/planting-photos-screen";

export default function PlantingPhotosRoute() {
  const { plantingId } = useLocalSearchParams<{ plantingId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Photos" }} />
      <PlantingPhotosScreen plantingId={plantingId} />
    </>
  );
}
