import { Stack, useLocalSearchParams } from "expo-router";

import { PlantingScreen } from "@/features/plantings/planting-screen";

export default function PlantingRoute() {
  const { plantingId } = useLocalSearchParams<{ plantingId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Planting" }} />
      <PlantingScreen plantingId={plantingId} />
    </>
  );
}
