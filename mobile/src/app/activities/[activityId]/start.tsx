import { Stack, useLocalSearchParams } from "expo-router";

import { StartWorkScreen } from "@/features/activities/start-work-screen";

export default function StartWorkRoute() {
  const { activityId, plantingId } = useLocalSearchParams<{
    activityId: string;
    plantingId?: string;
  }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Start your work" }} />
      <StartWorkScreen activityId={activityId} plantingId={plantingId} />
    </>
  );
}
