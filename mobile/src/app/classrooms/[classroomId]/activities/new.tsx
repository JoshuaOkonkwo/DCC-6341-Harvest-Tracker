import { Stack, useLocalSearchParams } from "expo-router";

import { NewActivityScreen } from "@/features/activities/new-activity-screen";

export default function NewActivityRoute() {
  const { classroomId } = useLocalSearchParams<{ classroomId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "New activity" }} />
      <NewActivityScreen classroomId={classroomId} />
    </>
  );
}
