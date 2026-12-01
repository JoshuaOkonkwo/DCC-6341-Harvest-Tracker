import { Stack, useLocalSearchParams } from "expo-router";

import { HarvestReportsScreen } from "@/features/reports/harvest-reports-screen";

export default function HarvestReportsRoute() {
  const { gardenId, gardenName } = useLocalSearchParams<{
    gardenId?: string;
    gardenName?: string;
  }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Harvest reports" }} />
      <HarvestReportsScreen key={gardenId} gardenId={gardenId} gardenName={gardenName} />
    </>
  );
}
