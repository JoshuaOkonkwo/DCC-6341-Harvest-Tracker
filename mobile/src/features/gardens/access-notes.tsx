import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { Pill } from "@/components/ui/pill";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";
import { ApiError } from "@/lib/api";

// Capabilities that don't change anything in a garden: seeing it, and (for Managers) changing who
// else can.
const NOT_CHANGES = new Set(["view", "manage_permissions"]);

// Whether someone can look at a garden, bed, or planting but change nothing in it.
export function isViewOnly(capabilities: string[]) {
  return capabilities.every((capability) => NOT_CHANGES.has(capability));
}

// Says plainly that the person can only look here, and who can change that.
export function ViewOnlyNote() {
  return (
    <View style={styles.viewOnly}>
      <Pill label="View only" tone="warning" />
      <Text style={styles.viewOnlyText}>
        {"You can look but not change anything here. Ask a Manager if you need to record here."}
      </Text>
    </View>
  );
}

// The API says 404 both for something deleted and for something the person can no longer see.
export function isNotFound(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 404;
}

// A page whose garden, bed, or planting is gone or no longer visible, for example after the person
// lost access while it was open. Trying again won't help, so it offers a way out instead.
export function NotFoundScreen({ message }: { message: string }) {
  const router = useRouter();

  return (
    <Screen>
      <ErrorNote message={message} />
      <Text style={styles.explain}>
        {"It may have been deleted, or you may no longer have access to it."}
      </Text>
      <Button
        label={router.canGoBack() ? "Go back" : "Go to Gardens"}
        variant="secondary"
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/gardens"))}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  viewOnly: { gap: 6 },
  viewOnlyText: { color: Palette.secondaryText, fontSize: 13, lineHeight: 19 },
  explain: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
