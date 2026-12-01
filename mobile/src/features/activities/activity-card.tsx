import { Pressable, StyleSheet, Text, View } from "react-native";

import { Pill } from "@/components/ui/pill";
import { Palette } from "@/constants/palette";

import { dueLabel, isPastDue, STATUS_LABELS } from "./activity-form";
import { IconTile, markLabel, ProgressBar, shortDueLabel, StatusMark } from "./activity-visuals";
import type { ActivitySummary } from "./types";

// An activity in a class's list, as Google Classroom lists classwork: an icon, the title, and when
// it's due, with what matters at a glance on the right. Its educators see how many have handed it
// in; a student sees where they stand. What to submit and where are on the activity itself. The
// list's group headings (Overdue, Upcoming, Closed, Archived) already give the status, so the only
// badge is "Past due", and a draft says so in words.
export function ActivityCard({
  activity,
  onPress,
}: {
  activity: ActivitySummary;
  onPress: () => void;
}) {
  const open = activity.status === "published";
  const pastDue = open && isPastDue(activity.dueAt);
  const status = pastDue ? "Past due" : STATUS_LABELS[activity.status];
  const counts = activity.participation;
  const handedIn = counts ? counts.submitted + counts.late : 0;
  // A student's own standing: their draft counts until they hand something in.
  const mine =
    activity.myStatus === "pending" && activity.hasDraft
      ? ("draft" as const)
      : activity.myStatus === "pending"
        ? undefined
        : activity.myStatus;

  const spoken = [
    `Open ${activity.title}`,
    status,
    dueLabel(activity.dueAt),
    counts ? `${handedIn} of ${counts.students} handed in` : undefined,
    mine ? markLabel(mine) : undefined,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      testID={`activity-${activity.id}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <IconTile name={open ? "leaf-outline" : "document-text-outline"} />
      <View style={styles.middle}>
        <Text style={styles.title} numberOfLines={2}>
          {activity.title}
        </Text>
        <View style={styles.meta}>
          <Text style={[styles.due, pastDue && styles.pastDue]}>
            {shortDueLabel(activity.dueAt)}
          </Text>
          {pastDue ? <Pill label="Past due" tone="warning" /> : null}
        </View>
        {activity.status === "draft" ? (
          <Text style={styles.due}>Draft, not visible to students</Text>
        ) : null}
      </View>
      {counts ? (
        <View style={styles.side}>
          <Text style={styles.count}>
            {handedIn}
            <Text style={styles.countOf}>{`/${counts.students}`}</Text>
          </Text>
          <View style={styles.bar}>
            <ProgressBar
              height={5}
              total={counts.students}
              parts={[
                { value: counts.submitted, color: Palette.actionGreen },
                { value: counts.late, color: Palette.warningText },
              ]}
            />
          </View>
        </View>
      ) : mine ? (
        <View style={styles.side}>
          <StatusMark status={mine} />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  pressed: { backgroundColor: Palette.paleGreen },
  middle: { flex: 1, gap: 4 },
  title: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  meta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  due: { color: Palette.secondaryText, fontSize: 13 },
  pastDue: { color: Palette.warningText, fontWeight: "600" },
  side: { alignItems: "flex-end", gap: 6 },
  count: { color: Palette.forest, fontSize: 18, fontWeight: "700" },
  countOf: { color: Palette.secondaryText, fontSize: 13, fontWeight: "500" },
  bar: { width: 52 },
});
