import { Stack, useLocalSearchParams } from "expo-router";

import { EditObservationScreen } from "@/features/observations/edit-observation-screen";

export default function EditObservationRoute() {
  const { observationId } = useLocalSearchParams<{ observationId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Edit observation" }} />
      <EditObservationScreen observationId={observationId} />
    </>
  );
}
