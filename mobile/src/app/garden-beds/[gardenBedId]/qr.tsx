import { Stack, useLocalSearchParams } from "expo-router";

import { GardenBedQrScreen } from "@/features/gardens/garden-bed-qr-screen";

export default function GardenBedQrRoute() {
  const { gardenBedId } = useLocalSearchParams<{ gardenBedId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "QR code" }} />
      <GardenBedQrScreen gardenBedId={gardenBedId} />
    </>
  );
}
