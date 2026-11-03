import { Stack, useLocalSearchParams } from "expo-router";

import { GardenBedScreen } from "@/features/gardens/garden-bed-screen";

export default function GardenBedRoute() {
  const { gardenBedId } = useLocalSearchParams<{ gardenBedId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Bed" }} />
      <GardenBedScreen gardenBedId={gardenBedId} />
    </>
  );
}
