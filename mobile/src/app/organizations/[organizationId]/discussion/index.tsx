import { Stack, useLocalSearchParams } from "expo-router";

import { BoardScreen } from "@/features/discussions/board-screen";

export default function DiscussionRoute() {
  const { organizationId } = useLocalSearchParams<{ organizationId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Discussion" }} />
      <BoardScreen organizationId={organizationId} />
    </>
  );
}
