import { Stack, useLocalSearchParams } from "expo-router";

import { NewGardenBedScreen } from "@/features/gardens/new-garden-bed-screen";

export default function NewGardenBedRoute() {
  const { gardenId } = useLocalSearchParams<{ gardenId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Add bed" }} />
      <NewGardenBedScreen gardenId={gardenId} />
    </>
  );
}
