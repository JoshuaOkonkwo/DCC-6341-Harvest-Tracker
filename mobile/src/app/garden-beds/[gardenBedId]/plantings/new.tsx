import { Stack, useLocalSearchParams } from "expo-router";

import { cellFromParams } from "@/features/plantings/planting-grid";
import { NewPlantingScreen } from "@/features/plantings/new-planting-screen";

export default function NewPlantingRoute() {
  // row and column are the empty cell of the bed's grid the planting goes in.
  const { gardenBedId, row, column } = useLocalSearchParams<{
    gardenBedId: string;
    row?: string;
    column?: string;
  }>();
  const cell = cellFromParams(row, column);

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Add planting" }} />
      <NewPlantingScreen gardenBedId={gardenBedId} row={cell?.row} column={cell?.column} />
    </>
  );
}
