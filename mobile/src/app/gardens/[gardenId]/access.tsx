import { Stack, useLocalSearchParams } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";
import { GardenAccessScreen } from "@/features/gardens/garden-access-screen";

// Opened as /gardens/:gardenId/access?organizationId=... The organization is passed along because no
// endpoint looks up a garden's owner yet.
export default function GardenAccessRoute() {
  const { gardenId, organizationId } = useLocalSearchParams<{
    gardenId: string;
    organizationId?: string;
  }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Garden access" }} />
      {organizationId ? (
        <GardenAccessScreen gardenId={gardenId} organizationId={organizationId} />
      ) : (
        <View style={styles.missing}>
          <Text style={styles.message}>{"Open this page from the garden's organization."}</Text>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  missing: { flex: 1, padding: 24, backgroundColor: Palette.pageBackground },
  message: { color: Palette.secondaryText, fontSize: 14 },
});
