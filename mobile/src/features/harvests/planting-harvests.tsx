import { useCallback } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EditLink } from "@/components/ui/edit-link";
import { ErrorNote } from "@/components/ui/error-note";
import { ExpandableText } from "@/components/ui/expandable-text";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { useRefreshOnPull } from "@/components/ui/pull-to-refresh";
import { Palette } from "@/constants/palette";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { PhotoRow } from "@/features/photos/photo-row";
import { deletePlantingPhoto } from "@/features/plantings/api";

import { listHarvests } from "./api";
import { formatHarvestedOn, yieldLabel } from "./format";
import type { Harvest, HarvestPhoto } from "./types";

type PlantingHarvestsProps = {
  plantingId: string;
  // Whether the person may change or delete this harvest (canChangeHarvest). The API refuses
  // everyone else anyway. Without it, no harvest offers Edit.
  canChange?: (harvest: Harvest) => boolean;
  // Opens the harvest to edit it, where it can also be deleted.
  onEdit?: (harvest: Harvest) => void;
  // Whether the person may delete this photo: anyone with edit_planting, or whoever added it. The API
  // refuses everyone else anyway. Without it, no photo can be deleted here.
  canDeletePhoto?: (photo: HarvestPhoto) => boolean;
};

// A planting's harvests, most recently harvested first, each with its amount, where it went, notes,
// and photos. Those allowed get Edit, whose screen also deletes it. Photo links expire, and
// harvests are recorded and edited on other screens, so the list reloads whenever the screen comes
// back into focus.
export function PlantingHarvests({
  plantingId,
  canChange = () => false,
  onEdit,
  canDeletePhoto = () => false,
}: PlantingHarvestsProps) {
  const loadPage = useCallback(
    (cursor?: string) => listHarvests(plantingId, { cursor }),
    [plantingId],
  );
  const harvests = usePagedResource(loadPage);
  useRefreshOnFocus(harvests.reload);
  useRefreshOnPull(harvests);

  if (harvests.error && !harvests.items) {
    return <LoadFailed message={harvests.error.message} onRetry={harvests.reload} />;
  }
  if (!harvests.items) return <LoadingNote label="Loading harvests…" />;

  return (
    <>
      {harvests.error ? (
        <LoadFailed message={harvests.error.message} onRetry={harvests.reload} />
      ) : null}
      {harvests.items.length === 0 ? <Text style={styles.empty}>No harvests yet.</Text> : null}
      {harvests.items.map((harvest) => (
        <Card key={harvest.id}>
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={styles.when}>
              {formatHarvestedOn(harvest.harvestedAt)}
            </Text>
            {canChange(harvest) ? (
              <EditLink
                accessibilityLabel={`Edit the harvest on ${formatHarvestedOn(harvest.harvestedAt)}`}
                onPress={() => onEdit?.(harvest)}
              />
            ) : null}
          </View>
          <Text style={styles.amount}>{yieldLabel(harvest)}</Text>
          {harvest.destination ? (
            <Text style={styles.destination}>{`Went to: ${harvest.destination}`}</Text>
          ) : null}
          {harvest.notes ? <ExpandableText text={harvest.notes} style={styles.notes} /> : null}
          <PhotoRow
            title="Harvest photos"
            photos={harvest.photos}
            label={(index) => `Harvest photo ${index + 1}`}
            deleting={{
              canDelete: canDeletePhoto,
              onDelete: async (photo) => {
                await deletePlantingPhoto(photo.id);
                harvests.reload();
              },
            }}
          />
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
  heading: { flexDirection: "row", alignItems: "center", gap: 12 },
  when: { flex: 1, color: Palette.forest, fontSize: 15, fontWeight: "600" },
  // The amount is what a harvest records, so it has its own line under the heading.
  amount: { color: Palette.forest, fontSize: 20, fontWeight: "600" },
  destination: { color: Palette.forest, fontSize: 14, lineHeight: 21 },
  // Notes are the record's own words, so they read as main text, not as a hint.
  notes: { color: Palette.forest, fontSize: 14, lineHeight: 21 },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
});
