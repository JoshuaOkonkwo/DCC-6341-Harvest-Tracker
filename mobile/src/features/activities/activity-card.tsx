import { Pressable, StyleSheet, Text, View } from "react-native";

import { Pill } from "@/components/ui/pill";
import { Palette } from "@/constants/palette";

import { dueLabel, isPastDue, linkLabel, requirementLabel, STATUS_LABELS } from "./activity-form";
import type { ActivitySummary } from "./types";

// An activity in a class's list: its title, when it's due, and what it asks for. The list's group
// headings (Overdue, Upcoming, Closed, Archived) already give the status, so the card adds only a
// "Past due" badge beside the title and a note on drafts. The badge sits in the title row, where
// the title gives way to it, so it never wraps under a long due date.
export function ActivityCard({
  activity,
  onPress,
}: {
  activity: ActivitySummary;
  onPress: () => void;
}) {
  const pastDue = activity.status === "published" && isPastDue(activity.dueAt);
  const status = pastDue ? "Past due" : STATUS_LABELS[activity.status];
  const asks = activity.requirements.map(requirementLabel).join(", ");

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${activity.title}, ${status}, ${dueLabel(activity.dueAt)}`}
      testID={`activity-${activity.id}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.top}>
        <Text style={styles.title} numberOfLines={2}>
          {activity.title}
        </Text>
        {pastDue ? <Pill label="Past due" tone="warning" /> : null}
      </View>
      <Text style={[styles.due, pastDue && styles.pastDue]}>{dueLabel(activity.dueAt)}</Text>
      {activity.status === "draft" ? (
        <Text style={styles.detail}>Draft, not visible to students</Text>
      ) : null}
      {activity.link ? <Text style={styles.detail}>{linkLabel(activity.link)}</Text> : null}
      {asks ? <Text style={styles.detail}>{asks}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: 16,
    gap: 6,
  },
  pressed: { backgroundColor: Palette.paleGreen },
  top: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  title: { flex: 1, color: Palette.forest, fontSize: 16, fontWeight: "700" },
  due: { color: Palette.forest, fontSize: 13, fontWeight: "500" },
  pastDue: { color: Palette.warningText },
  detail: { color: Palette.secondaryText, fontSize: 13, lineHeight: 18 },
});
