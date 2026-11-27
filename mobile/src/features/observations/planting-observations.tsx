import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/components/ui/error-note";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ExpandableText } from "@/components/ui/expandable-text";
import { SuccessNote } from "@/components/ui/success-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { useRefreshOnPull } from "@/components/ui/pull-to-refresh";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { PhotoRow } from "@/features/photos/photo-row";

import { deletePlantingPhoto } from "@/features/plantings/api";

import { deleteObservation, listObservations } from "./api";
import { formatObservedAt } from "./format";
import { MeasurementList } from "./measurement-list";
import type { GrowthObservation, ObservationPhoto } from "./types";

// A planting's observations, most recently observed first, each with its measurements as label
// and value rows divided by thin lines, its notes cut to three lines, and its photos on one
// line that open them full size. Those allowed can edit one, or delete it after a confirmation.
// Photo links expire, and a new observation is added on another
// screen, so the list reloads whenever the screen comes back into focus.
type PlantingObservationsProps = {
  plantingId: string;
  // Whether the person may delete this photo: anyone with edit_planting, or whoever added it. The API
  // refuses everyone else anyway. Without it, no photo can be deleted here.
  canDeletePhoto?: (photo: ObservationPhoto) => boolean;
  // Whether the person may change or delete this observation (canChangeObservation). The API
  // refuses everyone else anyway. Without it, no observation offers either.
  canChange?: (observation: GrowthObservation) => boolean;
  // Opens the observation to edit it.
  onEdit?: (observation: GrowthObservation) => void;
};

export function PlantingObservations({
  plantingId,
  canDeletePhoto = () => false,
  canChange = () => false,
  onEdit,
}: PlantingObservationsProps) {
  const loadPage = useCallback(
    (cursor?: string) => listObservations(plantingId, { cursor }),
    [plantingId],
  );
  const observations = usePagedResource(loadPage);
  const removing = useAction();
  const [confirming, setConfirming] = useState<string>();
  const [justDeleted, setJustDeleted] = useState(false);
  useRefreshOnFocus(observations.reload);
  useRefreshOnPull(observations);

  if (observations.error && !observations.items) {
    return <LoadFailed message={observations.error.message} onRetry={observations.reload} />;
  }
  if (!observations.items) return <LoadingNote label="Loading observations…" />;

  async function remove(observationId: string) {
    setJustDeleted(false);
    if (await removing.run(() => deleteObservation(observationId))) {
      setConfirming(undefined);
      setJustDeleted(true);
      observations.reload();
    }
  }

  return (
    <>
      {justDeleted ? <SuccessNote message="Observation deleted." /> : null}
      {observations.error ? (
        <LoadFailed message={observations.error.message} onRetry={observations.reload} />
      ) : null}
      {observations.items.length === 0 ? (
        <Text style={styles.empty}>No observations yet.</Text>
      ) : null}
      {observations.items.map((observation) => (
        <Card key={observation.id}>
          <Text accessibilityRole="header" style={styles.when}>
            {formatObservedAt(observation.observedAt)}
          </Text>
          <MeasurementList measurements={observation.measurements} />
          {observation.notes ? (
            <ExpandableText text={observation.notes} style={styles.notes} />
          ) : null}
          <PhotoRow
            title="Observation photos"
            photos={observation.photos}
            label={(index) => `Observation photo ${index + 1}`}
            deleting={{
              canDelete: canDeletePhoto,
              onDelete: async (photo) => {
                await deletePlantingPhoto(photo.id);
                observations.reload();
              },
            }}
          />
          {!canChange(observation) ? null : confirming === observation.id ? (
            <>
              <ConfirmPanel
                question={`Delete the observation from ${formatObservedAt(observation.observedAt)}? This also deletes its measurements and photos, and it can't be undone.`}
                confirmLabel="Yes, delete"
                confirmAccessibilityLabel={`Yes, delete the observation from ${formatObservedAt(observation.observedAt)}`}
                cancelAccessibilityLabel={`Cancel deleting the observation from ${formatObservedAt(observation.observedAt)}`}
                busy={removing.busy}
                onConfirm={() => remove(observation.id)}
                onCancel={() => setConfirming(undefined)}
              />
              {removing.error ? <ErrorNote message={removing.error} /> : null}
            </>
          ) : (
            <View style={styles.actions}>
              <View style={styles.action}>
                <Button
                  label="Edit"
                  accessibilityLabel={`Edit the observation from ${formatObservedAt(observation.observedAt)}`}
                  variant="secondary"
                  onPress={() => onEdit?.(observation)}
                />
              </View>
              <View style={styles.action}>
                <Button
                  label="Delete"
                  accessibilityLabel={`Delete the observation from ${formatObservedAt(observation.observedAt)}`}
                  variant="destructive"
                  onPress={() => {
                    removing.clearError();
                    setJustDeleted(false);
                    setConfirming(observation.id);
                  }}
                />
              </View>
            </View>
          )}
        </Card>
      ))}
      {observations.moreError ? <ErrorNote message={observations.moreError} /> : null}
      {observations.hasMore ? (
        <Button
          label="Show more observations"
          variant="secondary"
          loading={observations.loadingMore}
          onPress={observations.showMore}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", gap: 8 },
  action: { flex: 1 },
  when: { color: Palette.forest, fontSize: 15, fontWeight: "600" },
  // Notes are the record's own words, so they read as main text, not as a hint.
  notes: { color: Palette.forest, fontSize: 14, lineHeight: 21 },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
});
