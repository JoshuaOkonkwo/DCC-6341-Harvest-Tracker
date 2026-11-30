import { Pressable, StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

import { classTitle, studentsLabel } from "./classroom-form";
import { colorOf } from "@/constants/card-colors";
import type { ClassroomSummary } from "./types";

const ROLE_LABEL = { educator: "Educator", student: "Student" } as const;
const YOUR_PLACE = { educator: "you're an educator", student: "you're a student" } as const;

// A class in a list, painted in its colour: its name and section, how many students it has, and
// the person's own place in it.
export function ClassroomCard({
  classroom,
  onPress,
}: {
  classroom: ClassroomSummary;
  onPress: () => void;
}) {
  const role = classroom.myRole ? ROLE_LABEL[classroom.myRole] : undefined;
  const title = classTitle(classroom);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${title}${classroom.myRole ? `, ${YOUR_PLACE[classroom.myRole]}` : ""}`}
      testID={`classroom-${classroom.id}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colorOf(classroom.color) },
        pressed && styles.pressed,
      ]}
    >
      <Text style={styles.title} numberOfLines={2}>
        {title}
      </Text>
      <View style={styles.footer}>
        <Text style={styles.context}>{studentsLabel(classroom.studentCount)}</Text>
        {role ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{role}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, padding: 16, gap: 10, minHeight: 88 },
  pressed: { opacity: 0.85 },
  title: { color: Palette.white, fontSize: 16, fontWeight: "700" },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  context: { color: Palette.white, fontSize: 13 },
  badge: {
    backgroundColor: Palette.white,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  badgeText: { color: Palette.forest, fontSize: 11, fontWeight: "700" },
});
