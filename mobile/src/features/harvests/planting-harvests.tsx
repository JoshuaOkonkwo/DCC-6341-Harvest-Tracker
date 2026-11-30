import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { EditLink } from "@/components/ui/edit-link";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { useRefreshOnPull } from "@/components/ui/pull-to-refresh";
import { shortDay } from "@/components/ui/time-chart-geometry";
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

// A planting's harvests, most recently harvested first, as rows in one card: the day, the amount,
// and where it went. A harvest with notes or photos opens in place to show them, and closes again;
// opened in place rather than in a popup, so the list keeps its place and a photo can open full
// size. Those allowed get Edit, whose screen also deletes it. Photo links expire, and harvests are
// recorded and edited on other screens, so the list reloads whenever the screen comes back into
// focus.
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
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setOpened((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (harvests.error && !harvests.items) {
    return <LoadFailed message={harvests.error.message} onRetry={harvests.reload} />;
  }
  if (!harvests.items) return <LoadingNote label="Loading harvests…" />;
  const anyEditable = harvests.items.some(canChange);

  return (
    <>
      {harvests.error ? (
        <LoadFailed message={harvests.error.message} onRetry={harvests.reload} />
      ) : null}
      {harvests.items.length === 0 ? (
        <Text style={styles.empty}>No harvests yet.</Text>
      ) : (
        <View style={styles.list}>
          {harvests.items.map((harvest, index) => {
            const day = formatHarvestedOn(harvest.harvestedAt);
            const photoCount = harvest.photos.length;
            const more = Boolean(harvest.notes) || photoCount > 0;
            const open = more && opened.has(harvest.id);
            // The whole row in one sentence, for screen readers.
            const summary = [
              day,
              yieldLabel(harvest),
              harvest.destination ? `went to ${harvest.destination}` : null,
              harvest.notes ? "with notes" : null,
              photoCount ? `${photoCount} ${photoCount === 1 ? "photo" : "photos"}` : null,
            ]
              .filter(Boolean)
              .join(", ");
            const line = (
              <>
                <Text style={styles.when}>{shortDay(harvest.harvestedAt.slice(0, 10))}</Text>
                <Text style={styles.amount} numberOfLines={1}>
                  {yieldLabel(harvest)}
                </Text>
                <Text style={styles.destination} numberOfLines={1}>
                  {harvest.destination ?? ""}
                </Text>
                {/* The arrow has its slot on every row, so the columns line up. */}
                <View style={styles.arrow}>
                  {more ? (
                    <Ionicons
                      name={open ? "chevron-up" : "chevron-down"}
                      size={16}
                      color={Palette.subtleIcon}
                    />
                  ) : null}
                </View>
              </>
            );
            return (
              <View key={harvest.id} style={[styles.row, index > 0 && styles.divided]}>
                <View style={styles.top}>
                  {more ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={summary}
                      accessibilityState={{ expanded: open }}
                      onPress={() => toggle(harvest.id)}
                      style={({ pressed }) => [styles.line, pressed && styles.pressed]}
                    >
                      {line}
                    </Pressable>
                  ) : (
                    <View accessible accessibilityLabel={summary} style={styles.line}>
                      {line}
                    </View>
                  )}
                  {/* Once any row has Edit, every row keeps its slot, so the columns line up. */}
                  {anyEditable ? (
                    <View style={styles.edit}>
                      {canChange(harvest) ? (
                        <EditLink
                          accessibilityLabel={`Edit the harvest on ${day}`}
                          onPress={() => onEdit?.(harvest)}
                        />
                      ) : null}
                    </View>
                  ) : null}
                </View>
                {open ? (
                  <View style={styles.details}>
                    {harvest.notes ? <Text style={styles.notes}>{harvest.notes}</Text> : null}
                    <PhotoRow
                      title="Harvest photos"
                      photos={harvest.photos}
                      label={(photo) => `Harvest photo ${photo + 1}`}
                      deleting={{
                        canDelete: canDeletePhoto,
                        onDelete: async (photo) => {
                          await deletePlantingPhoto(photo.id);
                          harvests.reload();
                        },
                      }}
                    />
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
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
  list: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.white,
    overflow: "hidden",
  },
  row: { paddingHorizontal: 14, paddingVertical: 4 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Palette.supportingBorder },
  top: { flexDirection: "row", alignItems: "center", gap: 12 },
  // Day, amount, and where it went, across the row.
  line: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  pressed: { opacity: 0.6 },
  when: { width: 84, color: Palette.forest, fontSize: 14 },
  // The amount is what a harvest records, so it's the strongest thing on the row.
  amount: {
    color: Palette.forest,
    fontSize: 15,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  destination: { flex: 1, color: Palette.secondaryText, fontSize: 13, textAlign: "right" },
  arrow: { width: 16, alignItems: "center" },
  edit: { width: 48, alignItems: "flex-end" },
  details: { gap: 8, paddingBottom: 10 },
  // Notes are the record's own words, so they read as main text, not as a hint.
  notes: { color: Palette.forest, fontSize: 14, lineHeight: 21 },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
});
