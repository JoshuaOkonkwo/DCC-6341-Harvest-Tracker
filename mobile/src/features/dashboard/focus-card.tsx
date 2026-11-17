import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@react-native-vector-icons/ionicons";

import { Card } from "@/components/ui/card";

export function FocusCard() {
  return (
    <Card style={styles.card}>
      <View pointerEvents="none" style={styles.circle} />

      <View style={styles.row}>
        <View style={styles.content}>
          <Text style={styles.eyebrow}>TODAY’S FOCUS</Text>
          <Text accessibilityRole="header" style={styles.title}>
            A little care goes a long way
          </Text>
        </View>

        <Ionicons name="sunny-outline" size={25} color="#D9EFDF" />
      </View>

      <Text style={styles.description}>
        Check on your plants and record your garden’s progress today.
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#254F39",
    borderColor: "#254F39",
    borderRadius: 24,
    padding: 20,
    minHeight: 145,
    overflow: "hidden",
    justifyContent: "space-between",
  },
  circle: {
    position: "absolute",
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: "#326449",
    right: -40,
    top: -55,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  content: {
    flex: 1,
  },
  eyebrow: {
    color: "#D9EFDF",
    fontSize: 11,
    fontWeight: "700",
  },
  title: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "700",
    marginTop: 5,
  },
  description: {
    color: "#D9EFDF",
    fontSize: 13,
    lineHeight: 19,
  },
});
