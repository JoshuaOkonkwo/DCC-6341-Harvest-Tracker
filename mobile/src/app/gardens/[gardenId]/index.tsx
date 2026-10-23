import { Stack, useLocalSearchParams } from "expo-router";

import { GardenScreen } from "@/features/gardens/garden-screen";

export default function GardenRoute() {
  const { gardenId } = useLocalSearchParams<{ gardenId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Garden" }} />
      <GardenScreen gardenId={gardenId} />
    </>
  );
}
