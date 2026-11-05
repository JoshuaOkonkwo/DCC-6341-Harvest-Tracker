import { Stack, useLocalSearchParams } from "expo-router";

import { cellFromParams } from "@/features/gardens/garden-grid";
import { NewGardenBedScreen } from "@/features/gardens/new-garden-bed-screen";

export default function NewGardenBedRoute() {
  // row and column are set when the bed is being added to an empty cell of the garden's grid.
  const { gardenId, row, column } = useLocalSearchParams<{
    gardenId: string;
    row?: string;
    column?: string;
  }>();
  const cell = cellFromParams(row, column);

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Add bed" }} />
      <NewGardenBedScreen gardenId={gardenId} row={cell?.row} column={cell?.column} />
    </>
  );
}
