import { Stack, useLocalSearchParams } from "expo-router";

import { BoardPhotosScreen } from "@/features/discussions/board-photos-screen";

export default function BoardPhotosRoute() {
  const { organizationId } = useLocalSearchParams<{ organizationId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Board photos" }} />
      <BoardPhotosScreen organizationId={organizationId} />
    </>
  );
}
