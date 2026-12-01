import { Ionicons } from "@react-native-vector-icons/ionicons";
import { StyleSheet, Text, View } from "react-native";

import { Palette } from "@/constants/palette";

import type { ParticipationStatus, RequirementType } from "./types";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

// The pieces the activity screens share, in the manner of Google Classroom: an icon tile beside an
// activity, a status as an icon with a word, a student's initials, what to submit as chips, and a
// bar of how many have handed in.

// A rounded pale-green tile with a green line icon (ui-spec.md, section 7).
export function IconTile({ name, size = 40 }: { name: IconName; size?: number }) {
  return (
    <View
      style={[styles.tile, { width: size, height: size, borderRadius: size * 0.3 }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Ionicons name={name} size={size * 0.5} color={Palette.actionGreen} />
    </View>
  );
}

export type MarkStatus = ParticipationStatus | "draft" | "withdrawn";

const MARKS: Record<MarkStatus, { label: string; icon: IconName; color: string }> = {
  submitted: { label: "Handed in", icon: "checkmark-circle", color: Palette.actionGreen },
  late: { label: "Late", icon: "time-outline", color: Palette.warningText },
  missing: { label: "Missing", icon: "alert-circle-outline", color: Palette.warningText },
  pending: { label: "Not yet", icon: "ellipse-outline", color: Palette.secondaryText },
  draft: { label: "Draft", icon: "create-outline", color: Palette.information },
  withdrawn: { label: "Withdrawn", icon: "arrow-undo-outline", color: Palette.secondaryText },
};

export function markLabel(status: MarkStatus) {
  return MARKS[status].label;
}

// A status written out beside its icon, so colour is never the only cue.
export function StatusMark({ status }: { status: MarkStatus }) {
  const mark = MARKS[status];
  return (
    <View style={styles.mark}>
      <Ionicons name={mark.icon} size={16} color={mark.color} />
      <Text style={[styles.markLabel, { color: mark.color }]}>{mark.label}</Text>
    </View>
  );
}

// A student's initials on an action-green circle (ui-spec.md: initials represent accounts).
export function Avatar({ firstName, lastName }: { firstName: string; lastName: string }) {
  const initials = [firstName, lastName]
    .map((part) => Array.from(part.trim())[0] ?? "")
    .join("")
    .toUpperCase();
  return (
    <View
      style={styles.avatar}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {initials ? (
        <Text style={styles.initials}>{initials}</Text>
      ) : (
        <Ionicons name="person-outline" size={16} color={Palette.white} />
      )}
    </View>
  );
}

const REQUIREMENT_ICONS: Record<RequirementType, IconName> = {
  observation: "eye-outline",
  photo: "camera-outline",
  measurement: "resize-outline",
};

// What to submit, as a chip: "2 photos". With progress it reads "Height (cm) 1/2", and turns green
// with a tick once it's met.
export function RequirementChip({
  type,
  label,
  progress,
}: {
  type: RequirementType;
  label: string;
  progress?: { count: number; minimum: number; met: boolean };
}) {
  const met = progress?.met ?? false;
  return (
    <View style={[styles.chip, met && styles.chipMet]}>
      <Ionicons
        name={met ? "checkmark-circle" : REQUIREMENT_ICONS[type]}
        size={15}
        color={met ? Palette.actionGreen : Palette.deepGreen}
      />
      <Text style={styles.chipLabel}>{label}</Text>
      {progress ? (
        <Text style={styles.chipCount}>
          {`${Math.min(progress.count, progress.minimum)}/${progress.minimum}`}
        </Text>
      ) : null}
    </View>
  );
}

export function ChipRow({ children }: { children: React.ReactNode }) {
  return <View style={styles.chips}>{children}</View>;
}

// A thin bar split into coloured parts, such as handed in, late, and the rest. Decorative: the
// numbers beside it say the same in words.
export function ProgressBar({
  parts,
  total,
  height = 8,
}: {
  parts: { value: number; color: string }[];
  total: number;
  height?: number;
}) {
  return (
    <View
      style={[styles.track, { height, borderRadius: height / 2 }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {total > 0
        ? parts
            .filter((part) => part.value > 0)
            .map((part, index) => (
              <View
                key={index}
                style={{ flex: Math.min(part.value, total), backgroundColor: part.color }}
              />
            ))
        : null}
      {total > 0 ? (
        <View style={{ flex: Math.max(0, total - parts.reduce((sum, p) => sum + p.value, 0)) }} />
      ) : null}
    </View>
  );
}

// A big number over a small word, as Classroom shows "3 Turned in".
export function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${value} ${label.toLowerCase()}`}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

type RequirementShape = {
  requirementType: RequirementType;
  metricName: string | null;
  expectedUnit: string | null;
  minimumCount: number;
};

// A requirement's name, for showing beside progress: "Photos", "Height (cm)".
export function requirementName(requirement: RequirementShape) {
  if (requirement.requirementType === "observation") return "Observations";
  if (requirement.requirementType === "photo") return "Photos";
  const metric = requirement.metricName ?? "Measurement";
  const unit = requirement.expectedUnit ? ` (${requirement.expectedUnit})` : "";
  return `${metric.charAt(0).toUpperCase()}${metric.slice(1)}${unit}`;
}

// A requirement short enough for a chip: "2 photos", "3 × Height (cm)".
export function requirementShortLabel(requirement: RequirementShape) {
  const count = requirement.minimumCount;
  if (requirement.requirementType === "measurement") {
    return `${count} × ${requirementName(requirement)}`;
  }
  return `${count} ${requirement.requirementType}${count === 1 ? "" : "s"}`;
}

// "Due Thu, Dec 3", short enough for a list.
export function shortDueLabel(dueAt: string) {
  const text = new Date(dueAt).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  return `Due ${text}`;
}

const styles = StyleSheet.create({
  tile: {
    backgroundColor: Palette.paleGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  mark: { flexDirection: "row", alignItems: "center", gap: 4 },
  markLabel: { fontSize: 13, fontWeight: "600" },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Palette.actionGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  initials: { color: Palette.white, fontSize: 13, fontWeight: "700" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: Palette.paleGreen,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  chipMet: { backgroundColor: Palette.selectedGreen, borderColor: Palette.selectedGreen },
  chipLabel: { color: Palette.forest, fontSize: 13, fontWeight: "500" },
  chipCount: { color: Palette.secondaryText, fontSize: 13, fontWeight: "600" },
  track: {
    flexDirection: "row",
    overflow: "hidden",
    backgroundColor: Palette.border,
  },
  stat: { flex: 1, alignItems: "center", gap: 2 },
  statValue: { color: Palette.forest, fontSize: 22, fontWeight: "700" },
  statLabel: { color: Palette.secondaryText, fontSize: 12 },
});
