import { Stack, useLocalSearchParams } from "expo-router";

import { RequiresSignIn } from "@/features/auth/requires-sign-in";
import { OpenBedLinkScreen } from "@/features/gardens/open-bed-link-screen";

// Where a bed label's link lands when the phone's own camera scans it (see qr-link.ts). Printed
// labels hold this address, so it can't move.
export default function OpenBedLinkRoute() {
  const { qrIdentifier } = useLocalSearchParams<{ qrIdentifier: string }>();

  return (
    <RequiresSignIn destination={`/beds/qr/${encodeURIComponent(qrIdentifier)}`}>
      <Stack.Screen options={{ headerShown: true, title: "Bed" }} />
      <OpenBedLinkScreen qrIdentifier={qrIdentifier} />
    </RequiresSignIn>
  );
}
