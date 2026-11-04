import { Stack, useLocalSearchParams } from "expo-router";

import { EditPlantingScreen } from "@/features/plantings/edit-planting-screen";

export default function EditPlantingRoute() {
  const { plantingId, photoFailed } = useLocalSearchParams<{
    plantingId: string;
    photoFailed?: string;
  }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Edit planting" }} />
      <EditPlantingScreen plantingId={plantingId} photoFailed={photoFailed === "1"} />
    </>
  );
}
