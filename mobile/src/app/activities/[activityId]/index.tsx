import { Stack, useLocalSearchParams } from "expo-router";

import { ActivityScreen } from "@/features/activities/activity-screen";

export default function ActivityRoute() {
  const { activityId } = useLocalSearchParams<{ activityId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Activity" }} />
      <ActivityScreen activityId={activityId} />
    </>
  );
}
