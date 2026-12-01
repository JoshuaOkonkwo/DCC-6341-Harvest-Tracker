import { Pressable, StyleSheet, Text } from "react-native";

import { Palette } from "@/constants/palette";

import { classTitle, studentsLabel } from "./classroom-form";
import { colorOf } from "@/constants/card-colors";
import type { ClassroomSummary } from "./types";

const YOUR_PLACE = { educator: "You're an educator", student: "You're a student" } as const;

// A class in a list, painted in its colour: its name and section, how many students it has, and
// the person's own place in it.
export function ClassroomCard({
  classroom,
  onPress,
}: {
  classroom: ClassroomSummary;
  onPress: () => void;
}) {
  const title = classTitle(classroom);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${title}${classroom.myRole ? `, ${YOUR_PLACE[classroom.myRole].toLowerCase()}` : ""}`}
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
      <Text style={styles.context}>{studentsLabel(classroom.studentCount)}</Text>
      {classroom.myRole ? <Text style={styles.context}>{YOUR_PLACE[classroom.myRole]}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, padding: 16, gap: 10, minHeight: 88 },
  pressed: { opacity: 0.85 },
  title: { color: Palette.white, fontSize: 16, fontWeight: "700" },
  context: { color: Palette.white, fontSize: 13 },
});
