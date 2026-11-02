import { Stack, useLocalSearchParams } from "expo-router";

import { NewPlantingScreen } from "@/features/plantings/new-planting-screen";

export default function NewPlantingRoute() {
  const { gardenBedId } = useLocalSearchParams<{ gardenBedId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Add planting" }} />
      <NewPlantingScreen gardenBedId={gardenBedId} />
    </>
  );
}
