import { Stack, useLocalSearchParams } from "expo-router";

import { ActivitiesScreen } from "@/features/activities/activities-screen";

export default function ClassroomActivitiesRoute() {
  const { classroomId } = useLocalSearchParams<{ classroomId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Activities" }} />
      <ActivitiesScreen classroomId={classroomId} />
    </>
  );
}
