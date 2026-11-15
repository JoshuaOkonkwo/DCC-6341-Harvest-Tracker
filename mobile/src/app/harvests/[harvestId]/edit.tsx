import { Stack, useLocalSearchParams } from "expo-router";

import { EditHarvestScreen } from "@/features/harvests/edit-harvest-screen";

export default function EditHarvestRoute() {
  const { harvestId } = useLocalSearchParams<{ harvestId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Edit harvest" }} />
      <EditHarvestScreen harvestId={harvestId} />
    </>
  );
}
