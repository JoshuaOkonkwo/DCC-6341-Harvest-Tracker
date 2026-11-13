import { Stack, useLocalSearchParams } from "expo-router";

import { NewHarvestScreen } from "@/features/harvests/new-harvest-screen";

export default function NewHarvestRoute() {
  const { plantingId } = useLocalSearchParams<{ plantingId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Record harvest" }} />
      <NewHarvestScreen plantingId={plantingId} />
    </>
  );
}
