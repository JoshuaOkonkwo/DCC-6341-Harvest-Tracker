import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { LinkGroup, LinkRow } from "@/components/ui/link-row";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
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

import { deleteActivity, getActivity, getParticipation, updateActivity } from "./api";
import {
  dueLabel,
  isPastDue,
  linkLabel,
  PARTICIPATION_LABELS,
  requirementLabel,
  STATUS_LABELS,
} from "./activity-form";
import type { Activity, ActivityLink, ActivityStatus, ParticipationStatus } from "./types";

// What each status button does, and what is said once it's done.
const MOVES: {
  action: "publish" | "close" | "reopen" | "unarchive";
  to: ActivityStatus;
  label: string;
  done: string;
  variant: "primary" | "secondary";
}[] = [
  {
    action: "publish",
    to: "published",
    label: "Publish",
    done: "Activity published. The class's students can see it now.",
    variant: "primary",
  },
  {
    action: "close",
    to: "closed",
    label: "Close to new work",
    done: "Activity closed. Students can still see it.",
    variant: "secondary",
  },
  {
    action: "reopen",
    to: "published",
    label: "Reopen",
    done: "Activity reopened.",
    variant: "secondary",
  },
  {
    action: "unarchive",
    to: "closed",
    label: "Bring back",
    done: "Activity brought back, closed. Reopen it to take new work.",
    variant: "secondary",
  },
];

// One activity: what to do, when it's due, what it's about, and the evidence it asks for. Its
// educators and Managers can also change it, move it between draft, open, closed, and archived,
// and see who has submitted.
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
      <Details activity={a} />
      {a.actions.length > 0 ? (
        <Manage activity={a} onChanged={activity.reload} onFlash={flash.clear} />
      ) : null}
      {a.actions.includes("view_participation") ? <ParticipationSection activityId={a.id} /> : null}
    </Screen>
  );
}

function Details({ activity }: { activity: Activity }) {
  const pastDue = activity.status === "published" && isPastDue(activity.dueAt);
  return (
    <>
      <Card>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={styles.title}>
            {activity.title}
          </Text>
          <Pill
            label={STATUS_LABELS[activity.status]}
            tone={activity.status === "published" ? "green" : "quiet"}
          />
        </View>
        <Text style={[styles.due, pastDue && styles.pastDue]}>{dueLabel(activity.dueAt)}</Text>
        {pastDue ? (
          <View style={styles.pastDueRow}>
            <Pill label="Past due" tone="warning" />
            <Text style={styles.lateNote}>Late work is still accepted.</Text>
          </View>
        ) : null}
        <Text style={styles.body}>{activity.instructions}</Text>
      </Card>

      {activity.link ? <LinkSection link={activity.link} /> : null}

      <SectionHeader title="What to submit" />
      {activity.requirements.length === 0 ? (
        <Text style={styles.muted}>No requirements yet. Add one before publishing.</Text>
      ) : (
        <Card>
          {activity.requirements.map((requirement) => (
            <View key={requirement.id} style={styles.requirement}>
              <Text style={styles.requirementLabel}>{`• ${requirementLabel(requirement)}`}</Text>
              {requirement.instructions ? (
                <Text style={styles.muted}>{requirement.instructions}</Text>
              ) : null}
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

// The garden, bed, or planting the activity is about. It opens only for someone who can see it:
// a class doesn't give anyone access to its gardens.
function LinkSection({ link }: { link: ActivityLink }) {
  const router = useRouter();
  return (
    <>
      <SectionHeader title="Where" />
      {link.canView ? (
        <LinkGroup>
          <LinkRow label={linkLabel(link)} onPress={() => router.push(linkRoute(link))} />
        </LinkGroup>
      ) : (
        <Card>
          <Text style={styles.body}>{linkLabel(link)}</Text>
          <Text style={styles.muted}>
            You can&apos;t open this garden yet. Ask a Manager for access.
          </Text>
        </Card>
      )}
    </>
  );
}

// Editing, and moving the activity through its statuses. Archiving and deleting ask first.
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
  const [confirming, setConfirming] = useState<"archive" | "delete">();
  const [done, setDone] = useState<string>();
  const [moving, setMoving] = useState<ActivityStatus>();
  const can = (action: Activity["actions"][number]) => activity.actions.includes(action);

  async function move(to: ActivityStatus, message: string) {
    onFlash();
    setDone(undefined);
    setMoving(to);
    if (await acting.run(() => updateActivity(activity.id, { status: to }))) {
      setDone(message);
      setConfirming(undefined);
      onChanged();
    }
  }

  async function remove() {
    if (await acting.run(() => deleteActivity(activity.id))) {
      leaveFlash(activitiesFlashKey(activity.classroomId), `Deleted ${activity.title}.`);
      router.back();
    } else {
      setConfirming(undefined);
    }
  }

  const moves = MOVES.filter((m) => can(m.action));
  const lockedNote =
    activity.status === "archived"
      ? "Archived. Students can't see it. Bring it back to change it."
      : !can("edit")
        ? "This class is archived, so its activities can't change."
        : undefined;

  return (
    <View style={styles.manage}>
      {done ? <SuccessNote message={done} /> : null}
      {acting.error ? <ErrorNote message={acting.error} /> : null}
      {lockedNote ? <Text style={styles.muted}>{lockedNote}</Text> : null}
      {can("edit") ? (
        <Button
          label="Edit activity"
          variant={activity.status === "draft" ? "secondary" : "primary"}
          onPress={() => router.push(`/activities/${activity.id}/edit`)}
        />
      ) : null}
      {moves.map((m) => (
        <Button
          key={m.action}
          label={m.label}
          variant={m.variant}
          loading={acting.busy && moving === m.to && !confirming}
          disabled={acting.busy}
          onPress={() => move(m.to, m.done)}
        />
      ))}
      {can("archive") ? (
        confirming === "archive" ? (
          <ConfirmPanel
            question={`Archive ${activity.title}? Students stop seeing it, and its work is kept. You can bring it back later.`}
            confirmLabel="Yes, archive"
            confirmAccessibilityLabel={`Yes, archive ${activity.title}`}
            cancelAccessibilityLabel={`Cancel archiving ${activity.title}`}
            busy={acting.busy}
            onConfirm={() => move("archived", "Activity archived. Students no longer see it.")}
            onCancel={() => setConfirming(undefined)}
          />
        ) : (
          <Button
            label="Archive"
            variant="secondary"
            onPress={() => {
              acting.clearError();
              setConfirming("archive");
            }}
          />
        )
      ) : null}
      {can("delete") ? (
        confirming === "delete" ? (
          <ConfirmPanel
            question={`Delete the draft ${activity.title}? It's removed for good.`}
            confirmLabel="Yes, delete"
            confirmAccessibilityLabel={`Yes, delete ${activity.title}`}
            cancelAccessibilityLabel={`Cancel deleting ${activity.title}`}
            busy={acting.busy}
            onConfirm={remove}
            onCancel={() => setConfirming(undefined)}
          />
        ) : (
          <Button
            label="Delete draft"
            variant="destructive"
            onPress={() => {
              acting.clearError();
              setConfirming("delete");
            }}
          />
        )
      ) : null}
    </View>
  );
}

const PARTICIPATION_ORDER: ParticipationStatus[] = ["submitted", "late", "missing", "pending"];

const PARTICIPATION_TONES: Record<ParticipationStatus, "green" | "quiet" | "warning"> = {
  submitted: "green",
  late: "warning",
  missing: "warning",
  pending: "quiet",
};

// "1 submitted, 2 late, 3 missing", leaving out statuses nobody has.
function countsLabel(counts: Record<ParticipationStatus, number>) {
  return PARTICIPATION_ORDER.filter((status) => counts[status] > 0)
    .map((status) => `${counts[status]} ${PARTICIPATION_LABELS[status].toLocaleLowerCase()}`)
    .join(", ");
}

// Who in the class has submitted: on time, late, missing once the due date has passed, or not yet.
function ParticipationSection({ activityId }: { activityId: string }) {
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
        <LoadingNote label="Loading who has submitted…" />
      ) : participation.data.counts.students === 0 ? (
        <Text style={styles.muted}>This class has no students yet.</Text>
      ) : (
        <Card>
          <Text style={styles.body}>{countsLabel(participation.data.counts)}</Text>
          {participation.data.students.map((student) => (
            <View key={student.userId} style={styles.student}>
              <Text style={styles.studentName}>{`${student.firstName} ${student.lastName}`}</Text>
              <Pill
                label={PARTICIPATION_LABELS[student.status]}
                tone={PARTICIPATION_TONES[student.status]}
              />
            </View>
          ))}
        </Card>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  title: { flex: 1, color: Palette.forest, fontSize: 20, fontWeight: "700" },
  due: { color: Palette.forest, fontSize: 14, fontWeight: "600" },
  pastDue: { color: Palette.warningText },
  pastDueRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  lateNote: { color: Palette.secondaryText, fontSize: 13 },
  body: { color: Palette.forest, fontSize: 14, lineHeight: 21 },
  muted: { color: Palette.secondaryText, fontSize: 13, lineHeight: 19 },
  requirement: { gap: 2 },
  requirementLabel: { color: Palette.forest, fontSize: 14, fontWeight: "500" },
  manage: { gap: 12 },
  student: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  studentName: { flex: 1, color: Palette.forest, fontSize: 14 },
});
