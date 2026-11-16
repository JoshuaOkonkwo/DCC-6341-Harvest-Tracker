import { Stack, useLocalSearchParams } from "expo-router";

import { NewObservationScreen } from "@/features/observations/new-observation-screen";

export default function NewObservationRoute() {
  const { plantingId } = useLocalSearchParams<{ plantingId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Add observation" }} />
      <NewObservationScreen plantingId={plantingId} />
    </>
  );
}
