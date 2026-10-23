import { Stack } from "expo-router";

import { NewGardenScreen } from "@/features/gardens/new-garden-screen";

export default function NewGardenRoute() {
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "New garden" }} />
      <NewGardenScreen />
    </>
  );
}
