import { useCallback, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { useResource } from "@/hooks/use-resource";

import { getGarden, getGardenBed } from "./api";
import { bedQrLink } from "./qr-link";
import { printBedLabel, shareBedLabel, type BedLabel } from "./qr-label";

// The part of react-native-svg's Svg that getRef hands over: it draws the code as a base64 PNG.
type QrSvg = { toDataURL: (done: (base64: string) => void) => void };

// A bed's QR code, to print and attach to the bed. Anyone who can see the bed can print it: the code
// only names the bed, and opening it still needs permission to see the bed. The code is the same
// every time, so printing it again replaces a lost label without breaking the others.
export function GardenBedQrScreen({ gardenBedId }: { gardenBedId: string }) {
  const load = useCallback(async () => {
    const bed = await getGardenBed(gardenBedId);
    // The label names the garden too, so beds with the same name can be told apart.
    const garden = await getGarden(bed.gardenId);
    return { bed, garden };
  }, [gardenBedId]);
  const loaded = useResource(load);
  const printing = useAction();
  const sharing = useAction();
  const qr = useRef<QrSvg | null>(null);

  if (loaded.error && !loaded.data) {
    return (
      <Screen>
        <LoadFailed message={loaded.error.message} onRetry={loaded.reload} />
      </Screen>
    );
  }

  if (!loaded.data) {
    return (
      <Screen>
        <LoadingNote label="Loading QR code…" />
      </Screen>
    );
  }

  const { bed, garden } = loaded.data;

  async function label(): Promise<BedLabel> {
    const qrPng = await new Promise<string>((resolve, reject) => {
      if (qr.current) qr.current.toDataURL(resolve);
      else reject(new Error("The QR code isn't ready yet. Try again."));
    });
    return { bedName: bed.name, gardenName: garden.name, qrPng };
  }

  const busy = printing.busy || sharing.busy;
  const error = printing.error ?? sharing.error;

  return (
    <Screen>
      <Card style={styles.label}>
        <View accessible accessibilityRole="image" accessibilityLabel={`QR code for ${bed.name}`}>
          <QRCode
            value={bedQrLink(bed.qrIdentifier)}
            size={240}
            quietZone={8}
            color={Palette.forest}
            getRef={(svg: QrSvg | null) => (qr.current = svg)}
          />
        </View>
        <Text style={styles.title}>{bed.name}</Text>
        <Text style={styles.garden}>{garden.name}</Text>
      </Card>

      <Text style={styles.hint}>
        Print this label and attach it to the bed. Scanning it opens the bed for anyone who can see
        it. The code never changes, so you can print it again at any time.
      </Text>

      <Button
        label="Print label"
        loading={printing.busy}
        disabled={busy}
        onPress={() => {
          sharing.clearError();
          printing.run(async () => printBedLabel(await label()));
        }}
      />
      <Button
        label="Share as PDF"
        variant="secondary"
        loading={sharing.busy}
        disabled={busy}
        onPress={() => {
          printing.clearError();
          sharing.run(async () => shareBedLabel(await label()));
        }}
      />
      {error ? <ErrorNote message={error} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { alignItems: "center" },
  title: { color: Palette.forest, fontSize: 22, fontWeight: "500", textAlign: "center" },
  garden: { color: Palette.secondaryText, fontSize: 14, textAlign: "center" },
  hint: { color: Palette.secondaryText, fontSize: 13, lineHeight: 19 },
});
