import { Stack, useLocalSearchParams } from "expo-router";

import { YieldComparisonScreen } from "@/features/harvests/yield-comparison-screen";

export default function CompareYieldRoute() {
  const { plantingId } = useLocalSearchParams<{ plantingId: string }>();
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Compare yield" }} />
      <YieldComparisonScreen key={plantingId} plantingId={plantingId} />
    </>
  );
}
