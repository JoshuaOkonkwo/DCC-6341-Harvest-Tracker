import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { useIsFocused, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";
import { ApiError, errorMessage } from "@/lib/api";

import { getGardenBedByQrIdentifier } from "./api";
import { parseBedQrLink } from "./qr-link";

const NOT_OURS = "This isn't a Harvest Tracker bed code. Point the camera at a bed's label.";
// The same words whether the bed is gone or the person can't see it, so private beds aren't revealed.
const NOT_FOUND = "We couldn't find this bed, or you don't have access to it.";

// Scans a bed's printed QR code and opens the bed. The code only names the bed: opening it still
// needs permission to see it, which the API checks.
export function ScanBedScreen() {
  const router = useRouter();
  // Only one camera can run at a time, so it stops whenever another screen is in front.
  const focused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const insets = useSafeAreaInsets();
  const [looking, setLooking] = useState(false);
  const [problem, setProblem] = useState<string>();
  // The camera reports the same code many times a second. One lookup at a time, and a code that
  // already failed isn't tried again until the person asks.
  const busy = useRef(false);
  const lastFailed = useRef<string | undefined>(undefined);

  async function scanned({ data }: BarcodeScanningResult) {
    if (busy.current || data === lastFailed.current) return;
    const qrIdentifier = parseBedQrLink(data);
    if (qrIdentifier === undefined) {
      lastFailed.current = data;
      setProblem(NOT_OURS);
      return;
    }

    busy.current = true;
    setLooking(true);
    try {
      const bed = await getGardenBedByQrIdentifier(qrIdentifier);
      router.replace(`/garden-beds/${bed.id}`);
    } catch (error) {
      lastFailed.current = data;
      const notFound = error instanceof ApiError && (error.status === 404 || error.status === 400);
      setProblem(notFound ? NOT_FOUND : errorMessage(error));
    } finally {
      busy.current = false;
      setLooking(false);
    }
  }

  function scanAgain() {
    lastFailed.current = undefined;
    setProblem(undefined);
  }

  if (!permission) {
    return (
      <Screen>
        <LoadingNote label="Starting the camera…" />
      </Screen>
    );
  }

  if (!permission.granted) {
    return (
      <Screen>
        <Card>
          <Text accessibilityRole="header" style={styles.title}>
            Camera access needed
          </Text>
          <Text style={styles.text}>
            {permission.canAskAgain
              ? "Allow camera access to scan the QR code on a bed's label."
              : "Camera access is turned off for Harvest Tracker. Turn it on in Settings to scan a bed's label."}
          </Text>
          {permission.canAskAgain ? (
            <Button label="Allow camera access" onPress={requestPermission} />
          ) : (
            <Button label="Open Settings" onPress={() => void Linking.openSettings()} />
          )}
        </Card>
      </Screen>
    );
  }

  // The camera fills the screen and the message sits on top of it, above the home indicator, so the
  // camera's view can't cover it.
  return (
    <View style={styles.page}>
      {focused ? (
        <CameraView
          testID="qr-camera"
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={scanned}
        />
      ) : null}
      <Card style={[styles.panel, { bottom: insets.bottom + 16 }]}>
        {looking ? (
          <LoadingNote label="Opening the bed…" />
        ) : problem ? (
          <>
            <ErrorNote message={problem} />
            <Button label="Scan again" variant="secondary" onPress={scanAgain} />
          </>
        ) : (
          <Text style={styles.text}>Point the camera at the QR code on a bed&apos;s label.</Text>
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Palette.pageBackground },
  panel: { position: "absolute", left: 16, right: 16 },
  title: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  text: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
