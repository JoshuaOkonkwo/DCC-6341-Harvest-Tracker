import { Image } from "expo-image";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { SuccessNote } from "@/components/ui/success-note";
import { useRefreshOnPull } from "@/components/ui/pull-to-refresh";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";

import { deleteHarvest, listHarvests } from "./api";
import { formatHarvestedOn, yieldLabel } from "./format";
import type { Harvest } from "./types";

type PlantingHarvestsProps = {
  plantingId: string;
  // Whether the person may change or delete this harvest (canChangeHarvest). The API refuses
  // everyone else anyway. Without it, no harvest offers either.
  canChange?: (harvest: Harvest) => boolean;
  // Opens the harvest to edit it.
  onEdit?: (harvest: Harvest) => void;
  // After a harvest is deleted, since the planting's harvest stages may have changed.
  onDeleted?: () => void;
};

// A planting's harvests, most recently harvested first, each with its amount, where it went, notes,
// and photos. Those allowed can edit one, or delete it after a confirmation. Photo links expire, and
// harvests are recorded and edited on other screens, so the list reloads whenever the screen comes
// back into focus.
export function PlantingHarvests({
  plantingId,
  canChange = () => false,
  onEdit,
  onDeleted,
}: PlantingHarvestsProps) {
  const loadPage = useCallback(
    (cursor?: string) => listHarvests(plantingId, { cursor }),
    [plantingId],
  );
  const harvests = usePagedResource(loadPage);
  const removing = useAction();
  const [confirming, setConfirming] = useState<string>();
  const [justDeleted, setJustDeleted] = useState(false);
  useRefreshOnFocus(harvests.reload);
  useRefreshOnPull(harvests);

  async function remove(harvestId: string) {
    setJustDeleted(false);
    if (await removing.run(() => deleteHarvest(harvestId))) {
      setConfirming(undefined);
      setJustDeleted(true);
      harvests.reload();
      onDeleted?.();
    }
  }

  if (harvests.error && !harvests.items) {
    return <LoadFailed message={harvests.error.message} onRetry={harvests.reload} />;
  }
  if (!harvests.items) return <LoadingNote label="Loading harvests…" />;

  return (
    <>
      {harvests.error ? (
        <LoadFailed message={harvests.error.message} onRetry={harvests.reload} />
      ) : null}
      {justDeleted ? <SuccessNote message="Harvest deleted." /> : null}
      {harvests.items.length === 0 ? <Text style={styles.empty}>No harvests yet.</Text> : null}
      {harvests.items.map((harvest) => (
        <Card key={harvest.id}>
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={styles.when}>
              {formatHarvestedOn(harvest.harvestedAt)}
            </Text>
            <Text style={styles.amount}>{yieldLabel(harvest)}</Text>
          </View>
          {harvest.destination ? (
            <Text style={styles.destination}>{`Went to: ${harvest.destination}`}</Text>
          ) : null}
          {harvest.notes ? <Text style={styles.notes}>{harvest.notes}</Text> : null}
          {harvest.photos.length > 0 ? (
            <View style={styles.photos}>
              {harvest.photos.map((photo, index) =>
                photo.url ? (
                  <Image
                    key={photo.id}
                    source={{ uri: photo.url }}
                    style={styles.photo}
                    contentFit="cover"
                    accessibilityLabel={photo.caption ?? `Harvest photo ${index + 1}`}
                  />
                ) : (
                  <View key={photo.id} style={[styles.photo, styles.missing]}>
                    <Text style={styles.missingText}>Not available</Text>
                  </View>
                ),
              )}
            </View>
          ) : null}
          {!canChange(harvest) ? null : confirming === harvest.id ? (
            <>
              <ConfirmPanel
                question={`Delete the harvest of ${yieldLabel(harvest)} on ${formatHarvestedOn(harvest.harvestedAt)}? This also deletes its photos, and it can't be undone.`}
                confirmLabel="Yes, delete"
                confirmAccessibilityLabel={`Yes, delete the harvest on ${formatHarvestedOn(harvest.harvestedAt)}`}
                cancelAccessibilityLabel={`Cancel deleting the harvest on ${formatHarvestedOn(harvest.harvestedAt)}`}
                busy={removing.busy}
                onConfirm={() => remove(harvest.id)}
                onCancel={() => setConfirming(undefined)}
              />
              {removing.error ? <ErrorNote message={removing.error} /> : null}
            </>
          ) : (
            <View style={styles.actions}>
              <View style={styles.action}>
                <Button
                  label="Edit"
                  accessibilityLabel={`Edit the harvest on ${formatHarvestedOn(harvest.harvestedAt)}`}
                  variant="secondary"
                  onPress={() => onEdit?.(harvest)}
                />
              </View>
              <View style={styles.action}>
                <Button
                  label="Delete"
                  accessibilityLabel={`Delete the harvest on ${formatHarvestedOn(harvest.harvestedAt)}`}
                  variant="destructive"
                  onPress={() => {
                    removing.clearError();
                    setJustDeleted(false);
                    setConfirming(harvest.id);
                  }}
                />
              </View>
            </View>
          )}
        </Card>
      ))}
      {harvests.moreError ? <ErrorNote message={harvests.moreError} /> : null}
      {harvests.hasMore ? (
        <Button
          label="Show more harvests"
          variant="secondary"
          loading={harvests.loadingMore}
          onPress={harvests.showMore}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  when: { color: Palette.forest, fontSize: 15, fontWeight: "600" },
  amount: { color: Palette.forest, fontSize: 15, fontWeight: "500" },
  destination: { color: Palette.forest, fontSize: 14, lineHeight: 21 },
  notes: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  photo: { width: 96, height: 96, borderRadius: 12 },
  missing: { backgroundColor: Palette.paleGreen, alignItems: "center", justifyContent: "center" },
  missingText: { color: Palette.secondaryText, fontSize: 11, textAlign: "center" },
  actions: { flexDirection: "row", gap: 8 },
  action: { flex: 1 },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
});
