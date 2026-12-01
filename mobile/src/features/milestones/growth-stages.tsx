import { useCallback, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { DateField } from "@/components/ui/date-field";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { SuccessDialog } from "@/components/ui/success-dialog";
import { useRefreshOnPull } from "@/components/ui/pull-to-refresh";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";
import { fromDateText, toDateText } from "@/lib/date-text";

import { listMilestones, markStage, recordMilestoneViews, unmarkMilestone } from "./api";
import { BIG_CELEBRATIONS, formatReachedAt, reachedAtFrom, STAGES } from "./stages";
import type { GrowthStage, Milestone } from "./types";
import { stagesKey, useStageFill } from "./use-stage-fill";

type GrowthStagesProps = {
  plantingId: string;
  // add_milestone: marking and unmarking stages. Everyone who can see the planting sees its stages.
  canMark: boolean;
};

// A planting's growth stages, from Planted to Crop completed, as a timeline: dots joined by a line,
// each reached stage filled with its date, and the rest still to come. People with add_milestone
// mark the stages they see; the stages leading up to one are marked with it, so a plant never skips
// a stage. Unmarking a stage marked by mistake also unmarks the later ones marked by hand, until the
// planting has been harvested. Each stage to come says in a line what to look for. A stage
// reached while the timeline is showing fills in (see useStageFill). The first time someone opens
// the planting after a stage was reached, its congratulation pops up once, after the filling;
// marking a stage shows its congratulation once it has filled in.
export function GrowthStages({ plantingId, canMark }: GrowthStagesProps) {
  const load = useCallback(() => listMilestones(plantingId), [plantingId]);
  const stages = useResource(load);
  useRefreshOnFocus(stages.reload);
  useRefreshOnPull(stages);
  // The stage being marked, with the day typed for it.
  const [marking, setMarking] = useState<{ stage: GrowthStage; day: string; error?: string }>();
  const [unmarking, setUnmarking] = useState<Milestone>();
  // A congratulation already shown and closed, so it doesn't come back while views are recorded.
  const [dismissed, setDismissed] = useState<string>();
  // The stage just marked here, whose congratulation shows straight away.
  const [justMarked, setJustMarked] = useState<Milestone>();
  // The congratulation last shown, kept so the dialog doesn't go blank while it fades away.
  const [lastCelebrated, setLastCelebrated] = useState<Milestone>();
  const saving = useAction();
  const removing = useAction();
  const fill = useStageFill(stages.data?.stages);

  if (stages.error && !stages.data) {
    return <LoadFailed message={stages.error.message} onRetry={stages.reload} />;
  }
  if (!stages.data) return <LoadingNote label="Loading growth stages…" />;

  // A harvested plant went through the stages before it, so they can't be unmarked until its harvests
  // are deleted. The API refuses it too.
  const harvested = stages.data.stages.some((s) => s.stage === "first_harvest" && s.milestone);
  const unseen = stages.data.celebrate;
  // Held back while the timeline fills in, which it would hide.
  const filled = fill.settledKey === stagesKey(stages.data.stages);
  // The stage just marked waits for the stages to reload with it, so it fills in before it's
  // celebrated. If they can't be reloaded, it's celebrated anyway.
  const markedShown =
    justMarked !== undefined &&
    (Boolean(stages.error) || stages.data.stages.some((s) => s.milestone?.id === justMarked.id));
  const celebrating = !filled
    ? undefined
    : justMarked
      ? markedShown
        ? justMarked
        : undefined
      : unseen && unseen.id !== dismissed
        ? unseen
        : undefined;
  if (celebrating && celebrating.id !== lastCelebrated?.id) setLastCelebrated(celebrating);
  const dialog = celebrating ?? lastCelebrated;

  function closeCelebration() {
    if (justMarked) {
      setJustMarked(undefined);
      return;
    }
    if (!unseen) return;
    setDismissed(unseen.id);
    // Not seeing it recorded only means it pops up once more, so a failure isn't worth showing.
    recordMilestoneViews(plantingId).catch(() => undefined);
  }

  async function save() {
    if (!marking) return;
    const day = marking.day.trim();
    const error = !fromDateText(day)
      ? "Enter a real date as YYYY-MM-DD, for example 2026-04-02."
      : day > toDateText(new Date())
        ? "Choose a date that isn't in the future."
        : undefined;
    if (error) {
      setMarking({ ...marking, error });
      return;
    }
    const stage = marking.stage;
    await saving.run(async () => {
      const created = await markStage(plantingId, stage, reachedAtFrom(day));
      setMarking(undefined);
      setJustMarked(created);
      stages.reload();
    });
  }

  // Unmarking a stage also unmarks the later ones marked by hand, so the question names them all.
  function unmarkQuestion(stage: GrowthStage) {
    const list = stages.data!.stages;
    const from = list.findIndex((s) => s.stage === stage);
    const names = list
      .slice(from)
      .filter((s) => s.markedByHand && s.milestone)
      .map((s) => STAGES[s.stage].label);
    const named =
      names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
    return `Unmark ${named}? Use this if ${names.length === 1 ? "it was" : "they were"} marked by mistake.`;
  }

  async function unmark(milestone: Milestone) {
    if (await removing.run(() => unmarkMilestone(milestone.id))) {
      setUnmarking(undefined);
      stages.reload();
    }
  }

  return (
    <>
      {stages.error ? <LoadFailed message={stages.error.message} onRetry={stages.reload} /> : null}
      <Card style={styles.card}>
        {stages.data.stages.map(({ stage, markedByHand, milestone }, index, list) => {
          const { label, description } = STAGES[stage];
          const isMarking = marking?.stage === stage;
          const isUnmarking = unmarking !== undefined && unmarking.id === milestone?.id;
          const first = index === 0;
          const next = list[index + 1];
          return (
            <View key={stage} style={styles.stage}>
              {/* The line runs down the side: into this dot from the stage above, and on to the
                  next one. Each part fills as the stage it leads to is reached. */}
              <View
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={styles.rail}
              >
                <View style={[styles.lineIn, first ? styles.hiddenLine : styles.dividedLineIn]}>
                  <Animated.View
                    testID={`line-into-${stage}`}
                    style={[
                      styles.lineFill,
                      {
                        height: fill.lines[stage].interpolate({
                          inputRange: [0.75, 1],
                          outputRange: ["0%", "100%"],
                          extrapolate: "clamp",
                        }),
                      },
                    ]}
                  />
                </View>
                <View style={styles.dot}>
                  <Animated.View
                    testID={`dot-${stage}`}
                    style={[
                      styles.dotFill,
                      { opacity: fill.dots[stage], transform: [{ scale: fill.dots[stage] }] },
                    ]}
                  />
                </View>
                <View style={[styles.lineOut, !next && styles.hiddenLine]}>
                  {next ? (
                    <Animated.View
                      style={[
                        styles.lineFill,
                        {
                          height: fill.lines[next.stage].interpolate({
                            inputRange: [0, 0.75],
                            outputRange: ["0%", "100%"],
                            extrapolate: "clamp",
                          }),
                        },
                      ]}
                    />
                  ) : null}
                </View>
              </View>

              <View style={[styles.body, !first && styles.divided, next && styles.spaced]}>
                <View style={styles.row}>
                  <View style={styles.text}>
                    <Text style={[styles.label, milestone ? styles.reachedLabel : undefined]}>
                      {label}
                    </Text>
                    <Text style={styles.detail} numberOfLines={1}>
                      {milestone ? `Reached ${formatReachedAt(milestone.reachedAt)}` : description}
                    </Text>
                  </View>
                </View>

                {canMark && markedByHand && !milestone && !isMarking ? (
                  <Button
                    label="Mark reached"
                    accessibilityLabel={`Mark ${label} reached`}
                    variant="secondary"
                    onPress={() => {
                      saving.clearError();
                      setUnmarking(undefined);
                      setMarking({ stage, day: toDateText(new Date()) });
                    }}
                  />
                ) : null}

                {isMarking ? (
                  <View style={styles.panel}>
                    <DateField
                      label={`Date ${label.toLowerCase()} was reached`}
                      value={marking.day}
                      onChangeText={(day) => setMarking({ stage, day })}
                      error={marking.error}
                    />
                    {saving.error ? <ErrorNote message={saving.error} /> : null}
                    <Button
                      label="Save"
                      accessibilityLabel={`Save ${label}`}
                      loading={saving.busy}
                      onPress={save}
                    />
                    <Button
                      label="Cancel"
                      accessibilityLabel={`Cancel marking ${label}`}
                      variant="secondary"
                      disabled={saving.busy}
                      onPress={() => setMarking(undefined)}
                    />
                  </View>
                ) : null}

                {canMark && markedByHand && milestone && !harvested && !isUnmarking ? (
                  <Button
                    label="Unmark"
                    accessibilityLabel={`Unmark ${label}`}
                    variant="secondary"
                    onPress={() => {
                      removing.clearError();
                      setMarking(undefined);
                      setUnmarking(milestone);
                    }}
                  />
                ) : null}

                {isUnmarking && milestone ? (
                  <View style={styles.panel}>
                    <ConfirmPanel
                      question={unmarkQuestion(stage)}
                      confirmLabel="Yes, unmark"
                      confirmAccessibilityLabel={`Yes, unmark ${label}`}
                      cancelAccessibilityLabel={`Cancel unmarking ${label}`}
                      busy={removing.busy}
                      onConfirm={() => unmark(milestone)}
                      onCancel={() => setUnmarking(undefined)}
                    />
                    {removing.error ? <ErrorNote message={removing.error} /> : null}
                  </View>
                ) : null}
              </View>
            </View>
          );
        })}
      </Card>

      <SuccessDialog
        visible={celebrating !== undefined}
        title={dialog ? `${STAGES[dialog.stage].label}!` : ""}
        outcome={dialog ? STAGES[dialog.stage].message : ""}
        actionLabel="Keep growing"
        onAction={closeCelebration}
        confetti={dialog && BIG_CELEBRATIONS.has(dialog.stage) ? "big" : "burst"}
      />
    </>
  );
}

// The dot sits level with the stage's name: its 20 px line, less the 14 px dot, halved.
const DOT_SIZE = 14;
const DOT_TOP = (20 - DOT_SIZE) / 2;
const GAP = 12;
const LINE_WIDTH = 2;

const styles = StyleSheet.create({
  // The rows space themselves, so the line runs unbroken from one to the next.
  card: { gap: 0 },
  stage: { flexDirection: "row", gap: 12 },
  rail: { width: DOT_SIZE, alignItems: "center" },
  lineIn: { width: LINE_WIDTH, height: DOT_TOP, backgroundColor: Palette.border },
  dividedLineIn: { height: GAP + DOT_TOP },
  lineOut: { width: LINE_WIDTH, flex: 1, backgroundColor: Palette.border },
  hiddenLine: { backgroundColor: "transparent" },
  lineFill: { width: LINE_WIDTH, backgroundColor: Palette.actionGreen },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    borderWidth: 2,
    borderColor: Palette.border,
    backgroundColor: Palette.white,
    alignItems: "center",
    justifyContent: "center",
  },
  // Covers the grey ring, so a filled dot is solid green.
  dotFill: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    backgroundColor: Palette.actionGreen,
  },
  body: { flex: 1, gap: 10 },
  divided: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.border,
    paddingTop: GAP,
  },
  spaced: { paddingBottom: GAP },
  row: { flexDirection: "row", alignItems: "center" },
  text: { flex: 1, gap: 2 },
  label: { color: Palette.secondaryText, fontSize: 15, lineHeight: 20, fontWeight: "500" },
  reachedLabel: { color: Palette.forest, fontWeight: "600" },
  detail: { color: Palette.secondaryText, fontSize: 13, lineHeight: 18 },
  panel: { gap: 10 },
});
