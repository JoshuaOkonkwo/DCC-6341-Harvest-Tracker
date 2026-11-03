import { Stack, useLocalSearchParams } from "expo-router";

import { NewGardenScreen } from "@/features/gardens/new-garden-screen";

export default function NewGardenRoute() {
  // Set when the garden is being created from an organization's page.
  const { organizationId } = useLocalSearchParams<{ organizationId?: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "New garden" }} />
      <NewGardenScreen organizationId={organizationId || undefined} />
    </>
  );
}
