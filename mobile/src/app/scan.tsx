import { Stack } from "expo-router";

import { ScanBedScreen } from "@/features/gardens/scan-bed-screen";

export default function ScanRoute() {
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Scan QR code" }} />
      <ScanBedScreen />
    </>
  );
}
