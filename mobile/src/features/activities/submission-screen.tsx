import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { LinkGroup, LinkRow } from "@/components/ui/link-row";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { SuccessNote } from "@/components/ui/success-note";
import { Palette } from "@/constants/palette";
import { useAuth } from "@/contexts/AuthContext";
import { useAction } from "@/hooks/use-action";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";
import { listObservations } from "@/features/observations/api";
import { formatObservedAt, measurementLabel } from "@/features/observations/format";
import { MeasurementList } from "@/features/observations/measurement-list";
import { PhotoRow } from "@/features/photos/photo-row";
import { choosePhotos, takePhoto, type PickedPhoto } from "@/features/plantings/photo-picker";
import { plantingTitle } from "@/features/plantings/format";

import {
  addEvidencePhoto,
  changeSubmission,
  discardSubmission,
  getActivity,
  getSubmission,
  listStudentSubmissions,
  removeEvidencePhoto,
  reopenSubmission,
  submitSubmission,
  withdrawSubmission,
} from "./api";
import { dueLabel } from "./activity-form";
import {
  Avatar,
  ChipRow,
  IconTile,
  ProgressBar,
  RequirementChip,
  requirementName,
} from "./activity-visuals";
import { recountRequirements } from "./requirement-progress";
import type { GrowthObservationSummary, Submission } from "./types";

// The most photos a version can have attached (MAX_EVIDENCE in the backend).
const MAX_EVIDENCE = 10;

type Reload = () => void;
// Shows the version the API sent back after handing in, withdrawing or reopening.
type Answered = (answer: Submission) => void;
// The observations ticked but not saved yet, or null when the ticks match what's saved.
type Ticked = GrowthObservationSummary[] | null;
type IconName = React.ComponentProps<typeof Ionicons>["name"];

// One version of a student's work on an activity. The student builds a draft here: what's still
// needed, their observations of the planting to include, and photos such as a worksheet, then hands
// it in. Once handed in, they can withdraw it or start a new version. The class's educators open it
// from the activity's Students list and see everything included, with the student's other versions.
export function SubmissionScreen({ submissionId }: { submissionId: string }) {
  const { session } = useAuth();
  const load = useCallback(() => getSubmission(submissionId), [submissionId]);
  const submission = useResource(load);
  useRefreshOnFocus(submission.reload);
  // The API's answer to the student's last hand-in, withdraw or reopen, shown at once instead of
  // waiting for the page to load again. It stands until the next load lands.
  const [answer, setAnswer] = useState<{ data: Submission; over: Submission | undefined }>();
  const answered = useCallback(
    (data: Submission) => {
      setAnswer({ data, over: submission.data });
      // Loading again also drops any load started before the change, which would show old work.
      submission.reload();
    },
    [submission],
  );
  // Ticked observations not saved yet, so the requirement counts move with the ticks.
  const [ticked, setTicked] = useState<Ticked>(null);

  if (submission.error && !submission.data) {
    return (
      <Screen>
        <LoadFailed message={submission.error.message} onRetry={submission.reload} />
      </Screen>
    );
  }
  if (!submission.data) {
    return (
      <Screen>
        <LoadingNote label="Loading work…" />
      </Screen>
    );
  }

  const s = answer && answer.over === submission.data ? answer.data : submission.data;
  const isOwner = s.student.userId === session?.user.id;
  const editable = s.actions.includes("edit");
  const requirements =
    editable && ticked
      ? recountRequirements(
          s.requirements,
          ticked,
          s.evidence.filter((item) => item.evidenceKind === "photo").length,
        )
      : s.requirements;

  return (
    <Screen refresh={[submission]}>
      {submission.error ? (
        <LoadFailed message={submission.error.message} onRetry={submission.reload} />
      ) : null}
      <Header submission={s} isOwner={isOwner} />
      <RequirementsSection requirements={requirements} />
      <PlantingSection submission={s} />
      {editable && s.planting ? (
        <ChooseObservations
          submission={s}
          userId={session?.user.id}
          onChanged={submission.reload}
          onTicked={setTicked}
        />
      ) : (
        <IncludedObservations submission={s} />
      )}
      <EvidenceSection submission={s} editable={editable} onChanged={submission.reload} />
      {isOwner ? <StudentActions submission={s} onAnswered={answered} /> : null}
      {!isOwner ? <Versions submission={s} /> : null}
    </Screen>
  );
}

// How a version stands, as a banner: a draft, handed in (on time or late), or withdrawn.
function banner(submission: Submission): {
  label: string;
  icon: IconName;
  tone: "draft" | "done" | "late" | "quiet";
} {
  if (submission.status === "draft") {
    return { label: "Draft", icon: "create-outline", tone: "draft" };
  }
  if (submission.status === "withdrawn") {
    return { label: "Withdrawn", icon: "arrow-undo-outline", tone: "quiet" };
  }
  return submission.late
    ? { label: "Handed in late", icon: "time-outline", tone: "late" }
    : { label: "Handed in", icon: "checkmark-circle", tone: "done" };
}

function Header({ submission, isOwner }: { submission: Submission; isOwner: boolean }) {
  const load = useCallback(() => getActivity(submission.activityId), [submission.activityId]);
  const activity = useResource(load);
  // A student knows it's their own work; an educator needs to know whose it is.
  const student = `${submission.student.firstName} ${submission.student.lastName}`.trim();
  const state = banner(submission);

  return (
    <Card>
      <View style={styles.hero}>
        {isOwner ? (
          <IconTile name="leaf-outline" size={44} />
        ) : (
          <Avatar firstName={submission.student.firstName} lastName={submission.student.lastName} />
        )}
        <View style={styles.heroText}>
          <Text accessibilityRole="header" style={styles.title}>
            {activity.data?.title ?? "Activity"}
          </Text>
          {isOwner ? null : <Text style={styles.muted}>{student}</Text>}
        </View>
      </View>
      <View style={[styles.banner, styles[state.tone]]}>
        <Ionicons name={state.icon} size={20} color={BANNER_COLORS[state.tone]} />
        <View style={styles.bannerText}>
          <Text style={[styles.bannerLabel, { color: BANNER_COLORS[state.tone] }]}>
            {state.label}
          </Text>
          {submission.submittedAt ? (
            <Text style={styles.muted}>{formatObservedAt(submission.submittedAt)}</Text>
          ) : activity.data ? (
            <Text style={styles.muted}>{dueLabel(activity.data.dueAt)}</Text>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

const BANNER_COLORS = {
  draft: Palette.information,
  done: Palette.deepGreen,
  late: Palette.warningText,
  quiet: Palette.secondaryText,
} as const;

// How far the work goes toward each requirement, as a bar and a chip each: "Height (cm) 1/2".
function RequirementsSection({ requirements }: { requirements: Submission["requirements"] }) {
  if (requirements.length === 0) return null;
  const met = requirements.filter((requirement) => requirement.met).length;
  return (
    <Card>
      <View style={styles.cardTop}>
        <Text accessibilityRole="header" style={styles.cardTitle}>
          Requirements
        </Text>
        <Text style={styles.muted}>{`${met} of ${requirements.length} done`}</Text>
      </View>
      <ProgressBar
        total={requirements.length}
        parts={[{ value: met, color: Palette.actionGreen }]}
      />
      <ChipRow>
        {requirements.map((requirement) => (
          <View
            key={requirement.requirementId}
            accessible
            accessibilityLabel={`${requirementName(requirement).toLowerCase()}: ${requirement.count} of ${requirement.minimumCount}${requirement.met ? ", done" : ""}`}
          >
            <RequirementChip
              type={requirement.requirementType}
              label={requirementName(requirement)}
              progress={{
                count: requirement.count,
                minimum: requirement.minimumCount,
                met: requirement.met,
              }}
            />
          </View>
        ))}
      </ChipRow>
    </Card>
  );
}

// The planting the work is about, as a row. It opens only for someone who can see its garden.
function PlantingSection({ submission }: { submission: Submission }) {
  const router = useRouter();
  const planting = submission.planting;
  if (!planting) {
    return (
      <Card>
        <Text style={styles.muted}>The planting this work was about has been deleted.</Text>
      </Card>
    );
  }
  const label = `${plantingTitle(planting)}, ${planting.bedName}, ${planting.gardenName}`;
  const content = (
    <>
      <IconTile name="leaf-outline" size={36} />
      <View style={styles.heroText}>
        <Text style={styles.plantingName}>{plantingTitle(planting)}</Text>
        <Text style={styles.muted}>{`${planting.bedName}, ${planting.gardenName}`}</Text>
      </View>
    </>
  );
  return planting.canView ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => router.push(`/plantings/${planting.plantingId}`)}
      style={({ pressed }) => [styles.plantingRow, pressed && styles.pressed]}
    >
      {content}
      <Ionicons name="chevron-forward" size={16} color={Palette.subtleIcon} />
    </Pressable>
  ) : (
    <View style={styles.plantingRow} accessible accessibilityLabel={label}>
      {content}
    </View>
  );
}

// For a draft: the student's own observations of the planting, each ticked to include it, and a way
// to record a new one, which then shows here to tick.
function ChooseObservations({
  submission,
  userId,
  onChanged,
  onTicked,
}: {
  submission: Submission;
  userId: string | undefined;
  onChanged: Reload;
  onTicked: (ticked: Ticked) => void;
}) {
  const router = useRouter();
  const plantingId = submission.planting?.plantingId ?? "";
  const load = useCallback(() => listObservations(plantingId), [plantingId]);
  const observations = useResource(load);
  useRefreshOnFocus(observations.reload);
  const saving = useAction();
  const saved = submission.observations.map((observation) => observation.id);
  const savedKey = saved.join(",");
  // A tick shows at once, before the server has saved it: saving and reloading the work can take a
  // couple of seconds on a phone. It's kept until the reloaded work catches up (`basis` is what was
  // saved when it was ticked), and dropped if saving fails.
  const [ticked, setTicked] = useState<{ ids: string[]; basis: string } | null>(null);
  const showTicks = ticked !== null && (saving.busy || ticked.basis === savedKey);
  const included = new Set(showTicks ? ticked.ids : saved);
  // Tells the page which observations the ticks include, so its requirement counts can follow them.
  const tickedKey = showTicks ? ticked.ids.join(",") : null;
  const listed = observations.data?.items;
  useEffect(() => {
    if (tickedKey === null) {
      onTicked(null);
      return;
    }
    const known = new Map(
      [...submission.observations, ...(listed ?? [])].map((observation) => [
        observation.id,
        observation,
      ]),
    );
    onTicked(
      tickedKey
        .split(",")
        .filter(Boolean)
        .flatMap((id) => known.get(id) ?? []),
    );
  }, [tickedKey, listed, submission.observations, onTicked]);
  // The latest choice not yet sent, so quick taps are saved in order, each with the whole list.
  const unsent = useRef<string[] | null>(null);
  const sending = useRef(false);
  const mine = (observations.data?.items ?? []).filter(
    (observation) => observation.recordedByUserId === userId,
  );

  async function send() {
    if (sending.current) return;
    sending.current = true;
    let worked = true;
    while (unsent.current && worked) {
      const observationIds = unsent.current;
      unsent.current = null;
      worked = await saving.run(() => changeSubmission(submission.id, { observationIds }));
    }
    sending.current = false;
    if (!worked) {
      unsent.current = null;
      setTicked(null);
    }
    onChanged();
  }

  function toggle(observationId: string) {
    const next = included.has(observationId)
      ? [...included].filter((id) => id !== observationId)
      : [...included, observationId];
    setTicked({ ids: next, basis: savedKey });
    unsent.current = next;
    void send();
  }

  return (
    <>
      <SectionHeader
        title="Your observations"
        action={
          submission.planting?.canView
            ? {
                label: "Record",
                accessibilityLabel: "Record an observation",
                onPress: () => router.push(`/plantings/${plantingId}/observations/new`),
              }
            : undefined
        }
      />
      {saving.error ? <ErrorNote message={saving.error} /> : null}
      {observations.error && !observations.data ? (
        <LoadFailed message={observations.error.message} onRetry={observations.reload} />
      ) : !observations.data ? (
        <LoadingNote label="Loading your observations…" />
      ) : mine.length === 0 ? (
        <Card>
          <Text style={styles.muted}>
            You haven&apos;t recorded any observations of this planting yet. Record one, then tick
            it to include it.
          </Text>
        </Card>
      ) : (
        <View style={styles.options}>
          {mine.map((observation) => {
            const checked = included.has(observation.id);
            const summary = observation.measurements.map(measurementLabel).join(", ");
            const photos = observation.photos.length;
            return (
              <Pressable
                key={observation.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
                accessibilityLabel={`Include observation from ${formatObservedAt(observation.observedAt)}`}
                onPress={() => toggle(observation.id)}
                style={({ pressed }) => [
                  styles.card,
                  styles.option,
                  checked && styles.optionChecked,
                  pressed && styles.pressed,
                ]}
              >
                <View style={[styles.box, checked && styles.boxChecked]}>
                  {checked ? <Text style={styles.boxMark}>✓</Text> : null}
                </View>
                <View style={styles.optionText}>
                  <Text style={styles.optionDate}>{formatObservedAt(observation.observedAt)}</Text>
                  {summary ? <Text style={styles.body}>{summary}</Text> : null}
                  {observation.notes ? (
                    <Text style={styles.muted} numberOfLines={2}>
                      {observation.notes}
                    </Text>
                  ) : null}
                </View>
                {photos > 0 ? (
                  <View
                    style={styles.photoCount}
                    accessible
                    accessibilityLabel={`${photos} photo${photos === 1 ? "" : "s"}`}
                  >
                    <Ionicons name="camera-outline" size={14} color={Palette.secondaryText} />
                    <Text style={styles.muted}>{photos}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      )}
    </>
  );
}

// The observations a version includes, with their measurements and photos.
function IncludedObservations({ submission }: { submission: Submission }) {
  return (
    <>
      <SectionHeader title="Observations" />
      {submission.observations.length === 0 ? (
        <Text style={styles.muted}>No observations included.</Text>
      ) : (
        submission.observations.map((observation) => (
          <Card key={observation.id}>
            <Text style={styles.body}>{formatObservedAt(observation.observedAt)}</Text>
            {observation.notes ? <Text style={styles.muted}>{observation.notes}</Text> : null}
            <MeasurementList measurements={observation.measurements} />
            {observation.photos.length > 0 ? (
              <PhotoRow
                title="Observation photos"
                photos={observation.photos}
                label={(index) => `Observation photo ${index + 1}`}
              />
            ) : null}
          </Card>
        ))
      )}
    </>
  );
}

// Photos attached to the work that aren't garden records, such as a worksheet. A draft's can be
// added, up to 10, and removed.
function EvidenceSection({
  submission,
  editable,
  onChanged,
}: {
  submission: Submission;
  editable: boolean;
  onChanged: Reload;
}) {
  const adding = useAction();
  const photos = submission.evidence.map((item) => ({
    id: item.storedFileId,
    url: item.url,
    caption: item.caption,
    uploadedByUserId: submission.student.userId,
  }));
  const room = MAX_EVIDENCE - photos.length;

  function add(source: () => Promise<PickedPhoto[]>) {
    return adding.run(async () => {
      const picked = await source();
      for (const photo of picked.slice(0, room)) await addEvidencePhoto(submission.id, photo);
      if (picked.length > 0) onChanged();
    });
  }

  if (!editable && photos.length === 0) return null;
  return (
    <>
      <SectionHeader title="Photos" />
      <Card>
        {photos.length > 0 ? (
          <PhotoRow
            title="Photos of the work"
            photos={photos}
            label={(index) => `Photo of the work ${index + 1}`}
            deleting={
              editable
                ? {
                    canDelete: () => true,
                    onDelete: async (photo) => {
                      await removeEvidencePhoto(submission.id, photo.id);
                      onChanged();
                    },
                  }
                : undefined
            }
          />
        ) : (
          <Text style={styles.muted}>
            Add a photo of anything that isn&apos;t an observation, such as a worksheet.
          </Text>
        )}
        {editable && room > 0 ? (
          <View style={styles.prompt}>
            <Ionicons name="camera-outline" size={22} color={Palette.actionGreen} />
            <Text style={styles.promptTitle}>Add a photo</Text>
            <View style={styles.promptLinks}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: adding.busy }}
                disabled={adding.busy}
                hitSlop={8}
                onPress={() => add(() => choosePhotos(room))}
              >
                <Text style={styles.promptLink}>Choose from library</Text>
              </Pressable>
              <Text style={styles.muted}>or</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: adding.busy }}
                disabled={adding.busy}
                hitSlop={8}
                onPress={() =>
                  add(async () => {
                    const taken = await takePhoto();
                    return taken ? [taken] : [];
                  })
                }
              >
                <Text style={styles.promptLink}>take a photo</Text>
              </Pressable>
            </View>
            {adding.busy ? <LoadingNote label="Adding…" /> : null}
          </View>
        ) : null}
        {adding.error ? <ErrorNote message={adding.error} /> : null}
      </Card>
    </>
  );
}

// Handing in, throwing away a draft, withdrawing, and carrying on after withdrawing: either turning
// the withdrawn work back into a draft or starting a new version. Throwing away and withdrawing ask
// first.
function StudentActions({
  submission,
  onAnswered,
}: {
  submission: Submission;
  onAnswered: Answered;
}) {
  const router = useRouter();
  const acting = useAction();
  const [confirming, setConfirming] = useState<"discard" | "withdraw">();
  const [done, setDone] = useState<string>();
  const can = (action: Submission["actions"][number]) => submission.actions.includes(action);

  async function act(action: () => Promise<Submission>, message: string) {
    setDone(undefined);
    let answer: Submission | undefined;
    if (await acting.run(async () => (answer = await action()))) {
      setDone(message);
      setConfirming(undefined);
      if (answer) onAnswered(answer);
    }
  }

  async function discard() {
    if (await acting.run(() => discardSubmission(submission.id))) {
      if (router.canGoBack()) router.back();
      else router.replace(`/activities/${submission.activityId}`);
    } else {
      setConfirming(undefined);
    }
  }

  const closedNote =
    submission.status === "draft" && !can("submit")
      ? "This activity is closed, so this draft can't be handed in."
      : undefined;

  return (
    <View style={styles.actions}>
      {done ? <SuccessNote message={done} /> : null}
      {acting.error ? <ErrorNote message={acting.error} /> : null}
      {closedNote ? <Text style={styles.muted}>{closedNote}</Text> : null}
      {can("submit") ? (
        <Button
          label="Hand in"
          loading={acting.busy && !confirming}
          disabled={acting.busy}
          onPress={() =>
            act(() => submitSubmission(submission.id), "Handed in. Your teacher can see it now.")
          }
        />
      ) : null}
      {can("reopen") ? (
        <Button
          label="Continue last draft"
          loading={acting.busy && !confirming}
          disabled={acting.busy}
          onPress={() =>
            act(
              () => reopenSubmission(submission.id),
              "Back to a draft. Change it or hand it in again.",
            )
          }
        />
      ) : null}
      {can("start_new_version") ? (
        <Button
          label="Start a new version"
          variant={submission.status === "withdrawn" && !can("reopen") ? "primary" : "secondary"}
          disabled={acting.busy}
          onPress={() =>
            router.push({
              pathname: "/activities/[activityId]/start",
              params: {
                activityId: submission.activityId,
                ...(submission.planting ? { plantingId: submission.planting.plantingId } : {}),
              },
            })
          }
        />
      ) : null}
      {can("withdraw") ? (
        confirming === "withdraw" ? (
          <ConfirmPanel
            question="Withdraw this work? Your teacher stops seeing it. You can carry on with it as a draft or start a new version."
            confirmLabel="Yes, withdraw"
            confirmAccessibilityLabel="Yes, withdraw this work"
            cancelAccessibilityLabel="Cancel withdrawing"
            busy={acting.busy}
            onConfirm={() => act(() => withdrawSubmission(submission.id), "Work withdrawn.")}
            onCancel={() => setConfirming(undefined)}
          />
        ) : (
          <Button
            label="Withdraw"
            variant="secondary"
            onPress={() => {
              acting.clearError();
              setConfirming("withdraw");
            }}
          />
        )
      ) : null}
      {can("discard") ? (
        confirming === "discard" ? (
          <ConfirmPanel
            question="Throw away this draft? Your observations stay on the planting."
            confirmLabel="Yes, throw away"
            confirmAccessibilityLabel="Yes, throw away this draft"
            cancelAccessibilityLabel="Cancel throwing away"
            busy={acting.busy}
            onConfirm={discard}
            onCancel={() => setConfirming(undefined)}
          />
        ) : (
          <Button
            label="Throw away draft"
            variant="destructive"
            onPress={() => {
              acting.clearError();
              setConfirming("discard");
            }}
          />
        )
      ) : null}
    </View>
  );
}

// For educators: every version this student has handed in, newest first, to open another one.
function Versions({ submission }: { submission: Submission }) {
  const router = useRouter();
  const load = useCallback(
    () => listStudentSubmissions(submission.activityId, submission.student.userId),
    [submission.activityId, submission.student.userId],
  );
  const versions = useResource(load);
  const others = (versions.data?.items ?? []).filter((item) => item.id !== submission.id);
  if (others.length === 0) return null;
  return (
    <>
      <SectionHeader title="Other versions" />
      <LinkGroup>
        {others.map((item) => (
          <LinkRow
            key={item.id}
            label={`Version ${item.version}`}
            value={
              item.submittedAt
                ? `${item.late ? "Late, " : ""}${formatObservedAt(item.submittedAt)}`
                : undefined
            }
            onPress={() => router.replace(`/submissions/${item.id}`)}
          />
        ))}
      </LinkGroup>
    </>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: "row", alignItems: "center", gap: 12 },
  heroText: { flex: 1, gap: 2 },
  title: { color: Palette.forest, fontSize: 20, fontWeight: "700" },
  body: { color: Palette.forest, fontSize: 14, lineHeight: 21 },
  muted: { color: Palette.secondaryText, fontSize: 13, lineHeight: 19 },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  draft: { backgroundColor: Palette.informationSurface },
  done: { backgroundColor: Palette.selectedGreen },
  late: { backgroundColor: Palette.warningSurface },
  quiet: { backgroundColor: Palette.paleGreen },
  bannerText: { flex: 1 },
  bannerLabel: { fontSize: 15, fontWeight: "700" },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardTitle: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  plantingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.white,
  },
  plantingName: { color: Palette.forest, fontSize: 15, fontWeight: "700" },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 52,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  optionChecked: { borderColor: Palette.actionGreen, backgroundColor: Palette.softGreen },
  pressed: { backgroundColor: Palette.paleGreen },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: Palette.supportingBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  boxChecked: { backgroundColor: Palette.actionGreen, borderColor: Palette.actionGreen },
  boxMark: { color: Palette.white, fontSize: 13, fontWeight: "700" },
  optionText: { flex: 1, gap: 2 },
  optionDate: { color: Palette.forest, fontSize: 14, fontWeight: "600" },
  card: { backgroundColor: Palette.white },
  photoCount: { flexDirection: "row", alignItems: "center", gap: 4 },
  options: { gap: 8 },
  prompt: {
    alignItems: "center",
    gap: 4,
    paddingVertical: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: Palette.supportingBorder,
  },
  promptTitle: { color: Palette.forest, fontSize: 14, fontWeight: "600" },
  promptLinks: { flexDirection: "row", alignItems: "center", gap: 6 },
  promptLink: { color: Palette.actionGreen, fontSize: 13, fontWeight: "600" },
  actions: { gap: 12 },
});
