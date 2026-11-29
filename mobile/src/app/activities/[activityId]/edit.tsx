import { Stack, useLocalSearchParams } from "expo-router";

import { EditActivityScreen } from "@/features/activities/edit-activity-screen";

export default function EditActivityRoute() {
  const { activityId } = useLocalSearchParams<{ activityId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Edit activity" }} />
      <EditActivityScreen activityId={activityId} />
    </>
  );
}
