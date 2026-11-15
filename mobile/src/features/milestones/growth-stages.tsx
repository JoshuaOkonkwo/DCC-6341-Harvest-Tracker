import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { DateField } from "@/components/ui/date-field";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { SuccessDialog } from "@/components/ui/success-dialog";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";
import { fromDateText, toDateText } from "@/lib/date-text";

import { listMilestones, markStage, recordMilestoneViews, unmarkMilestone } from "./api";
import { formatReachedAt, reachedAtFrom, STAGES } from "./stages";
import type { GrowthStage, Milestone } from "./types";

type GrowthStagesProps = {
  plantingId: string;
  // add_milestone: marking and unmarking stages. Everyone who can see the planting sees its stages.
  canMark: boolean;
};

// A planting's growth stages, from Planted to Crop completed, as a timeline: each reached stage with
// its date, and the rest still to come. People with add_milestone mark the stages they see; the
// stages leading up to one are marked with it, so a plant never skips a stage. Unmarking a stage
// marked by mistake also unmarks the later ones marked by hand. The first time someone opens the planting after a stage was reached,
// its congratulation pops up once. Marking a stage shows its congratulation straight away.
export function GrowthStages({ plantingId, canMark }: GrowthStagesProps) {
  const load = useCallback(() => listMilestones(plantingId), [plantingId]);
  const stages = useResource(load);
  useRefreshOnFocus(stages.reload);
  // The stage being marked, with the day typed for it.
  const [marking, setMarking] = useState<{ stage: GrowthStage; day: string; error?: string }>();
  const [unmarking, setUnmarking] = useState<Milestone>();
  // A congratulation already shown and closed, so it doesn't come back while views are recorded.
  const [dismissed, setDismissed] = useState<string>();
  // The stage just marked here, whose congratulation shows straight away.
  const [justMarked, setJustMarked] = useState<Milestone>();
  const saving = useAction();
  const removing = useAction();

  if (stages.error && !stages.data) {
    return <LoadFailed message={stages.error.message} onRetry={stages.reload} />;
  }
  if (!stages.data) return <LoadingNote label="Loading growth stages…" />;

  const unseen = stages.data.celebrate;
  const celebrating = justMarked ?? (unseen && unseen.id !== dismissed ? unseen : undefined);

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
      <Card>
        {stages.data.stages.map(({ stage, markedByHand, milestone }, index) => {
          const { label, reachedBy } = STAGES[stage];
          const isMarking = marking?.stage === stage;
          const isUnmarking = unmarking !== undefined && unmarking.id === milestone?.id;
          return (
            <View key={stage} style={[styles.stage, index > 0 && styles.divided]}>
              <View style={styles.row}>
                <View
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={[styles.dot, milestone ? styles.reachedDot : undefined]}
                />
                <View style={styles.text}>
                  <Text style={[styles.label, milestone ? styles.reachedLabel : undefined]}>
                    {label}
                  </Text>
                  <Text style={styles.detail}>
                    {milestone
                      ? `Reached ${formatReachedAt(milestone.reachedAt)}`
                      : markedByHand
                        ? "To come"
                        : `To come. ${reachedBy ?? ""}`.trim()}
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

              {canMark && markedByHand && milestone && !isUnmarking ? (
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
          );
        })}
      </Card>

      <SuccessDialog
        visible={celebrating !== undefined}
        title={celebrating ? `${STAGES[celebrating.stage].label}!` : ""}
        outcome={celebrating ? STAGES[celebrating.stage].message : ""}
        actionLabel="Keep growing"
        onAction={closeCelebration}
      />
    </>
  );
}

const styles = StyleSheet.create({
  stage: { gap: 10 },
  divided: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.border,
    paddingTop: 12,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: Palette.border,
    backgroundColor: Palette.white,
  },
  reachedDot: { borderColor: Palette.actionGreen, backgroundColor: Palette.actionGreen },
  text: { flex: 1, gap: 2 },
  label: { color: Palette.secondaryText, fontSize: 15, fontWeight: "500" },
  reachedLabel: { color: Palette.forest, fontWeight: "600" },
  detail: { color: Palette.secondaryText, fontSize: 13, lineHeight: 18 },
  panel: { gap: 10 },
});
