import { Stack, useLocalSearchParams } from "expo-router";

import { NewPostScreen } from "@/features/discussions/composer-screen";

export default function NewPostRoute() {
  const { organizationId } = useLocalSearchParams<{ organizationId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "New post" }} />
      <NewPostScreen organizationId={organizationId} />
    </>
  );
}
