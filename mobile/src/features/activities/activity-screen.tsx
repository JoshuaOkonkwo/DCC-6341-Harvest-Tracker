import { Ionicons } from "@react-native-vector-icons/ionicons";
import { Stack, useRouter } from "expo-router";
import { Fragment, useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { OptionsButton, OptionsMenu, type MenuOption } from "@/components/ui/options-menu";
import { Pill } from "@/components/ui/pill";
import { useRefreshOnPull } from "@/components/ui/pull-to-refresh";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { SuccessNote } from "@/components/ui/success-note";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { activitiesFlashKey, activityFlashKey, leaveFlash, useFlash } from "@/hooks/use-flash";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";
import { ApiError } from "@/lib/api";

import {
  deleteActivity,
  getActivity,
  getMySubmission,
  getParticipation,
  updateActivity,
} from "./api";
import { dueLabel, isPastDue, linkLabel, STATUS_LABELS } from "./activity-form";
import {
  Avatar,
  ChipRow,
  IconTile,
  markLabel,
  ProgressBar,
  RequirementChip,
  requirementName,
  requirementShortLabel,
  Stat,
  StatusMark,
  type MarkStatus,
} from "./activity-visuals";
import type { Activity, ActivityLink, ActivityStatus } from "./types";

// What each status move does, and what is said once it's done.
const MOVES: {
  action: "publish" | "close" | "reopen" | "unarchive";
  to: ActivityStatus;
  label: string;
  done: string;
}[] = [
  {
    action: "publish",
    to: "published",
    label: "Publish",
    done: "Activity published. The class's students can see it now.",
  },
  {
    action: "close",
    to: "closed",
    label: "Close to new work",
    done: "Activity closed. Students can still see it.",
  },
  { action: "reopen", to: "published", label: "Reopen", done: "Activity reopened." },
  {
    action: "unarchive",
    to: "closed",
    label: "Bring back",
    done: "Activity brought back, closed. Reopen it to take new work.",
  },
];

// One activity, laid out the way Google Classroom shows an assignment: a header with the title, when
// it's due, and the instructions; what to submit as chips; then, for its educators, how many have
// handed it in and each student's work, and for a student, a "Your work" card with one next step.
// Editing and moving it between open, closed, and archived are in the gear menu at the top.
export function ActivityScreen({ activityId }: { activityId: string }) {
  const load = useCallback(() => getActivity(activityId), [activityId]);
  const activity = useResource(load);
  useRefreshOnFocus(activity.reload);
  const flash = useFlash(activityFlashKey(activityId));

  if (activity.error && !activity.data) {
    return (
      <Screen>
        <LoadFailed message={activity.error.message} onRetry={activity.reload} />
      </Screen>
    );
  }
  if (!activity.data) {
    return (
      <Screen>
        <LoadingNote label="Loading activity…" />
      </Screen>
    );
  }

  const a = activity.data;
  return (
    <Screen refresh={[activity]}>
      {flash.message ? <SuccessNote message={flash.message} /> : null}
      {activity.error ? (
        <LoadFailed message={activity.error.message} onRetry={activity.reload} />
      ) : null}
      {a.actions.length > 0 ? (
        <Manage activity={a} onChanged={activity.reload} onFlash={flash.clear} />
      ) : null}
      <Details activity={a} />
      {a.actions.includes("view_participation") ? <ParticipationSection activityId={a.id} /> : null}
      {a.actions.length === 0 ? <YourWork activity={a} /> : null}
    </Screen>
  );
}

function Details({ activity }: { activity: Activity }) {
  const open = activity.status === "published";
  const pastDue = open && isPastDue(activity.dueAt);
  return (
    <>
      <Card>
        <View style={styles.hero}>
          <IconTile name={open ? "leaf-outline" : "document-text-outline"} size={48} />
          <View style={styles.heroText}>
            <Text accessibilityRole="header" style={styles.title}>
              {activity.title}
            </Text>
            <View style={styles.meta}>
              <Ionicons name="calendar-outline" size={14} color={Palette.secondaryText} />
              <Text style={[styles.due, pastDue && styles.pastDue]}>
                {dueLabel(activity.dueAt)}
              </Text>
            </View>
          </View>
        </View>
        {!open || pastDue ? (
          <View style={styles.meta}>
            {!open ? <Pill label={STATUS_LABELS[activity.status]} tone="quiet" /> : null}
            {pastDue ? (
              <>
                <Pill label="Past due" tone="warning" />
                <Text style={styles.muted}>Late work is still accepted.</Text>
              </>
            ) : null}
          </View>
        ) : null}
        <View style={styles.divider} />
        <Text style={styles.body}>{activity.instructions}</Text>
        {activity.link ? <Where link={activity.link} /> : null}
      </Card>

      <SectionHeader title="What to submit" />
      {activity.requirements.length === 0 ? (
        <Text style={styles.muted}>No requirements yet. Add one before publishing.</Text>
      ) : (
        <Card>
          <ChipRow>
            {activity.requirements.map((requirement) => (
              <RequirementChip
                key={requirement.id}
                type={requirement.requirementType}
                label={requirementShortLabel(requirement)}
              />
            ))}
          </ChipRow>
          {activity.requirements
            .filter((requirement) => requirement.instructions)
            .map((requirement) => (
              <View key={requirement.id} style={styles.note}>
                <Text style={styles.noteName}>{requirementName(requirement)}</Text>
                <Text style={styles.muted}>{requirement.instructions}</Text>
              </View>
            ))}
        </Card>
      )}
    </>
  );
}

// Where the link opens: the planting, the bed, or the garden.
function linkRoute(link: ActivityLink) {
  if (link.kind === "planting") return `/plantings/${link.plantingId}` as const;
  if (link.kind === "bed") return `/garden-beds/${link.gardenBedId}` as const;
  return `/gardens/${link.gardenId}` as const;
}

// The garden, bed, or planting the activity is about, as a row in the header. It opens only for
// someone who can see it: a class doesn't give anyone access to its gardens.
function Where({ link }: { link: ActivityLink }) {
  const router = useRouter();
  const label = linkLabel(link);
  const icon = link.kind === "planting" ? "leaf-outline" : "location-outline";
  if (!link.canView) {
    return (
      <View style={styles.where}>
        <Ionicons name={icon} size={18} color={Palette.secondaryText} />
        <View style={styles.whereText}>
          <Text style={styles.body}>{label}</Text>
          <Text style={styles.muted}>
            You can&apos;t open this garden yet. Ask a Manager for access.
          </Text>
        </View>
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => router.push(linkRoute(link))}
      style={({ pressed }) => [styles.where, styles.whereLink, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={18} color={Palette.actionGreen} />
      <Text style={[styles.whereText, styles.whereLabel]}>{label}</Text>
      <Ionicons name="chevron-forward" size={16} color={Palette.subtleIcon} />
    </Pressable>
  );
}

type Menu = "closed" | "open" | "archive" | "delete";

// Editing and moving the activity through its statuses, from the gear at the top. A draft's one
// next step, publishing, stays on the page. Archiving and deleting ask first.
function Manage({
  activity,
  onChanged,
  onFlash,
}: {
  activity: Activity;
  onChanged: () => void;
  onFlash: () => void;
}) {
  const router = useRouter();
  const acting = useAction();
  const [menu, setMenu] = useState<Menu>("closed");
  const [done, setDone] = useState<string>();
  const can = (action: Activity["actions"][number]) => activity.actions.includes(action);

  async function move(to: ActivityStatus, message: string) {
    onFlash();
    setDone(undefined);
    setMenu("closed");
    if (await acting.run(() => updateActivity(activity.id, { status: to }))) {
      setDone(message);
      onChanged();
    }
  }

  async function remove() {
    if (await acting.run(() => deleteActivity(activity.id))) {
      setMenu("closed");
      leaveFlash(activitiesFlashKey(activity.classroomId), `Deleted ${activity.title}.`);
      router.back();
    }
  }

  const publish = can("publish") ? MOVES[0] : undefined;
  const options: MenuOption[] = [];
  if (can("edit")) {
    options.push({
      label: "Edit activity",
      onPress: () => {
        setMenu("closed");
        router.push(`/activities/${activity.id}/edit`);
      },
    });
  }
  for (const m of MOVES.slice(1)) {
    if (can(m.action)) options.push({ label: m.label, onPress: () => move(m.to, m.done) });
  }
  if (can("archive")) {
    options.push({
      label: "Archive",
      onPress: () => {
        acting.clearError();
        setMenu("archive");
      },
    });
  }
  if (can("delete")) {
    options.push({
      label: "Delete draft",
      destructive: true,
      onPress: () => {
        acting.clearError();
        setMenu("delete");
      },
    });
  }

  const lockedNote =
    activity.status === "archived"
      ? "Archived. Students can't see it. Bring it back to change it."
      : !can("edit")
        ? "This class is archived, so its activities can't change."
        : undefined;

  return (
    <>
      <Stack.Screen
        options={{
          headerRight:
            options.length > 0
              ? () => <OptionsButton label="Activity options" onPress={() => setMenu("open")} />
              : undefined,
        }}
      />
      <OptionsMenu
        visible={menu !== "closed"}
        onClose={() => setMenu("closed")}
        title={activity.title}
        options={options}
      >
        {menu === "archive" ? (
          <ConfirmPanel
            question={`Archive ${activity.title}? Students stop seeing it, and its work is kept. You can bring it back later.`}
            confirmLabel="Yes, archive"
            confirmAccessibilityLabel={`Yes, archive ${activity.title}`}
            cancelAccessibilityLabel={`Cancel archiving ${activity.title}`}
            busy={acting.busy}
            onConfirm={() => move("archived", "Activity archived. Students no longer see it.")}
            onCancel={() => setMenu("open")}
          />
        ) : menu === "delete" ? (
          <>
            <ConfirmPanel
              question={`Delete the draft ${activity.title}? It's removed for good.`}
              confirmLabel="Yes, delete"
              confirmAccessibilityLabel={`Yes, delete ${activity.title}`}
              cancelAccessibilityLabel={`Cancel deleting ${activity.title}`}
              busy={acting.busy}
              onConfirm={remove}
              onCancel={() => setMenu("open")}
            />
            {acting.error ? <ErrorNote message={acting.error} /> : null}
          </>
        ) : undefined}
      </OptionsMenu>

      {done ? <SuccessNote message={done} /> : null}
      {acting.error && menu === "closed" ? <ErrorNote message={acting.error} /> : null}
      {lockedNote ? <Text style={styles.muted}>{lockedNote}</Text> : null}
      {publish ? (
        <Button
          label={publish.label}
          loading={acting.busy}
          disabled={acting.busy}
          onPress={() => move(publish.to, publish.done)}
        />
      ) : null}
    </>
  );
}

// Who in the class has handed it in, as big numbers over a bar, then each student with their
// status. Someone who has handed something in opens their latest version.
function ParticipationSection({ activityId }: { activityId: string }) {
  const router = useRouter();
  const load = useCallback(() => getParticipation(activityId), [activityId]);
  const participation = useResource(load);
  useRefreshOnFocus(participation.reload);
  useRefreshOnPull(participation);

  return (
    <>
      <SectionHeader title="Students" />
      {participation.error && !participation.data ? (
        <LoadFailed message={participation.error.message} onRetry={participation.reload} />
      ) : !participation.data ? (
        <LoadingNote label="Loading who has handed it in…" />
      ) : participation.data.counts.students === 0 ? (
        <Text style={styles.muted}>This class has no students yet.</Text>
      ) : (
        <Card>
          <Counts counts={participation.data.counts} />
          <View style={styles.divider} />
          <View>
            {participation.data.students.map((student, index) => {
              const name = `${student.firstName} ${student.lastName}`.trim();
              const submissionId = student.submissionId;
              const row = (
                <>
                  <Avatar firstName={student.firstName} lastName={student.lastName} />
                  <Text style={styles.studentName} numberOfLines={1}>
                    {name}
                  </Text>
                  <StatusMark status={student.status} />
                  {submissionId ? (
                    <Ionicons name="chevron-forward" size={16} color={Palette.subtleIcon} />
                  ) : (
                    <View style={styles.chevronSpace} />
                  )}
                </>
              );
              return (
                <Fragment key={student.userId}>
                  {index > 0 ? <View style={styles.rowDivider} /> : null}
                  {submissionId ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${name}'s work, ${markLabel(student.status)}`}
                      onPress={() => router.push(`/submissions/${submissionId}`)}
                      style={({ pressed }) => [styles.student, pressed && styles.pressed]}
                    >
                      {row}
                    </Pressable>
                  ) : (
                    <View style={styles.student}>{row}</View>
                  )}
                </Fragment>
              );
            })}
          </View>
        </Card>
      )}
    </>
  );
}

function Counts({
  counts,
}: {
  counts: { students: number; submitted: number; late: number; missing: number; pending: number };
}) {
  return (
    <View style={styles.counts}>
      <View style={styles.stats}>
        <Stat value={counts.submitted} label="Handed in" />
        <Stat value={counts.late} label="Late" />
        {counts.missing > 0 ? <Stat value={counts.missing} label="Missing" /> : null}
        {counts.pending > 0 || counts.missing === 0 ? (
          <Stat value={counts.pending} label="Not yet" />
        ) : null}
      </View>
      <ProgressBar
        total={counts.students}
        parts={[
          { value: counts.submitted, color: Palette.actionGreen },
          { value: counts.late, color: Palette.warningText },
        ]}
      />
    </View>
  );
}

// A student's own work on the activity, as Classroom's "Your work" card: where they stand, how far
// their work goes toward each requirement, and one button to start, carry on, or look at it.
// Other teachers who can see the class aren't students of it, and see nothing here.
function YourWork({ activity }: { activity: Activity }) {
  const router = useRouter();
  const load = useCallback(() => getMySubmission(activity.id), [activity.id]);
  const mine = useResource(load);
  useRefreshOnFocus(mine.reload);
  useRefreshOnPull(mine);

  if (mine.error instanceof ApiError && mine.error.status === 403) return null;
  const open = activity.status === "published";
  const submission = mine.data?.submission ?? null;
  const mark: MarkStatus | undefined = !mine.data
    ? undefined
    : submission?.status === "draft"
      ? "draft"
      : mine.data.status;
  const openWork = () => submission && router.push(`/submissions/${submission.id}`);

  return (
    <Card>
      <View style={styles.workTop}>
        <Text accessibilityRole="header" style={styles.workTitle}>
          Your work
        </Text>
        {mark ? <StatusMark status={mark} /> : null}
      </View>
      {mine.error && !mine.data ? (
        <LoadFailed message={mine.error.message} onRetry={mine.reload} />
      ) : !mine.data ? (
        <LoadingNote label="Loading your work…" />
      ) : (
        <>
          {submission && submission.requirements.length > 0 ? (
            <ChipRow>
              {submission.requirements.map((requirement) => (
                <RequirementChip
                  key={requirement.requirementId}
                  type={requirement.requirementType}
                  label={requirementName(requirement)}
                  progress={{
                    count: requirement.count,
                    minimum: requirement.minimumCount,
                    met: requirement.met,
                  }}
                />
              ))}
            </ChipRow>
          ) : null}
          {submission?.status === "withdrawn" ? (
            <Text style={styles.muted}>{`You withdrew version ${submission.version}.`}</Text>
          ) : null}
          {submission?.status === "draft" ? (
            <Button label="Carry on with your draft" onPress={openWork} />
          ) : submission ? (
            <Button label="View my work" variant="secondary" onPress={openWork} />
          ) : open ? (
            <Button
              label="Start my work"
              onPress={() =>
                router.push({
                  pathname: "/activities/[activityId]/start",
                  params: { activityId: activity.id },
                })
              }
            />
          ) : (
            <Text style={styles.muted}>This activity is closed to new work.</Text>
          )}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: "row", alignItems: "center", gap: 14 },
  heroText: { flex: 1, gap: 4 },
  title: { color: Palette.forest, fontSize: 22, fontWeight: "700" },
  meta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  due: { color: Palette.secondaryText, fontSize: 13 },
  pastDue: { color: Palette.warningText, fontWeight: "600" },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: Palette.border },
  body: { color: Palette.forest, fontSize: 14, lineHeight: 21 },
  muted: { color: Palette.secondaryText, fontSize: 13, lineHeight: 19 },
  where: { flexDirection: "row", alignItems: "center", gap: 10 },
  whereLink: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: Palette.paleGreen,
  },
  whereText: { flex: 1, gap: 2 },
  whereLabel: { color: Palette.deepGreen, fontSize: 14, fontWeight: "600" },
  note: { gap: 2 },
  noteName: { color: Palette.forest, fontSize: 13, fontWeight: "600" },
  counts: { gap: 12 },
  stats: { flexDirection: "row" },
  student: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 52,
    borderRadius: 10,
  },
  rowDivider: { height: StyleSheet.hairlineWidth, backgroundColor: Palette.border, marginLeft: 46 },
  pressed: { backgroundColor: Palette.paleGreen },
  studentName: { flex: 1, color: Palette.forest, fontSize: 14, fontWeight: "500" },
  chevronSpace: { width: 16 },
  workTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  workTitle: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
});
