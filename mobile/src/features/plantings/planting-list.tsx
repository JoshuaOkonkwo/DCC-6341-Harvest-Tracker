import { useRouter } from "expo-router";
import { useCallback } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { LinkCard } from "@/components/ui/link-card";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { SectionHeader } from "@/components/ui/section-header";
import { Palette } from "@/constants/palette";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";

import { listPlantings } from "./api";
import { formatPlantedOn, plantingTitle, quantityLabel } from "./format";

type PlantingListProps = { gardenBedId: string; capabilities: string[] };

// A bed's plantings, newest first. Everyone who can see the bed can open each one; adding takes
// create_planting and is left out without it. The API refuses it anyway.
export function PlantingList({ gardenBedId, capabilities }: PlantingListProps) {
  const router = useRouter();
  const loadPage = useCallback(
    (cursor?: string) => listPlantings(gardenBedId, { cursor }),
    [gardenBedId],
  );
  const plantings = usePagedResource(loadPage);
  useRefreshOnFocus(plantings.reload);

  const canAdd = capabilities.includes("create_planting");
  const add = () => router.push(`/garden-beds/${gardenBedId}/plantings/new`);
  const isEmpty = plantings.items?.length === 0;

  return (
    <>
      <SectionHeader
        title="Plantings"
        action={
          canAdd && plantings.items && !isEmpty
            ? { label: "Add", accessibilityLabel: "Add planting", onPress: add }
            : undefined
        }
      />

      {plantings.error ? (
        <LoadFailed message={plantings.error.message} onRetry={plantings.reload} />
      ) : null}
      {!plantings.items && !plantings.error ? <LoadingNote label="Loading plantings…" /> : null}
      {isEmpty ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>
            {canAdd
              ? "No plantings yet. Add one to start recording what grows here."
              : "No plantings yet."}
          </Text>
          {canAdd ? <Button label="Add planting" onPress={add} /> : null}
        </View>
      ) : null}
      {plantings.items?.map((planting) => (
        <LinkCard
          key={planting.id}
          label={`Open ${plantingTitle(planting)}`}
          onPress={() => router.push(`/plantings/${planting.id}`)}
        >
          <Text style={styles.name}>{plantingTitle(planting)}</Text>
          <Text style={styles.details}>
            {`${quantityLabel(planting)} · planted ${formatPlantedOn(planting.plantedAt)}`}
          </Text>
        </LinkCard>
      ))}
      {plantings.moreError ? <ErrorNote message={plantings.moreError} /> : null}
      {plantings.hasMore ? (
        <Button
          label="Show more plantings"
          variant="secondary"
          loading={plantings.loadingMore}
          onPress={plantings.showMore}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  name: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  details: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  empty: { gap: 12 },
  emptyText: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
