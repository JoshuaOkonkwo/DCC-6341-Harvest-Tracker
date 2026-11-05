import { StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";
import { useAuth } from "@/contexts/AuthContext";
import { destinationReason } from "@/lib/pending-destination";

// Why a link brought the person to a signed-out screen, such as "Log in to accept this invite." Shown
// only when a link is waiting. `lead` is how this screen's sentence starts.
export function SignInReason({ lead }: { lead: string }) {
  const { pendingDestination } = useAuth();
  const reason = pendingDestination ? destinationReason(pendingDestination) : undefined;
  if (!reason) return null;

  return (
    <View accessible accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.note}>
      <Text style={styles.text}>{`${lead} to ${reason}.`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  note: {
    alignSelf: "stretch",
    backgroundColor: Palette.informationSurface,
    borderRadius: 12,
    padding: 12,
  },
  text: { color: Palette.information, fontSize: 13, lineHeight: 19, textAlign: "center" },
});
