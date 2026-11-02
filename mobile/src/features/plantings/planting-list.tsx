import { useRouter } from "expo-router";
import { useCallback } from "react";
import { StyleSheet, Text } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/components/ui/error-note";
import { LinkCard } from "@/components/ui/link-card";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Palette } from "@/constants/palette";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";

import { listPlantings } from "./api";
import { plantedOnFrom } from "./planting-form";
import type { Planting } from "./types";

function PlantingSummary({ planting }: { planting: Planting }) {
  return (
    <>
      <Text style={styles.name}>
        {planting.variety ? `${planting.cropName} (${planting.variety})` : planting.cropName}
      </Text>
      <Text style={styles.details}>
        {`${planting.initialQuantity} ${planting.initialQuantityUnit}, planted ${plantedOnFrom(planting.plantedAt)}`}
      </Text>
    </>
  );
}

type PlantingListProps = { gardenBedId: string; capabilities: string[] };

// A bed's plantings. Actions the person's capabilities don't include are left out. The API refuses
// them anyway.
export function PlantingList({ gardenBedId, capabilities }: PlantingListProps) {
  const router = useRouter();
  const loadPage = useCallback(
    (cursor?: string) => listPlantings(gardenBedId, { cursor }),
    [gardenBedId],
  );
  const plantings = usePagedResource(loadPage);
  useRefreshOnFocus(plantings.reload);

  const canAdd = capabilities.includes("create_planting");
  const canEdit = capabilities.includes("edit_planting");

  return (
    <>
      <Text style={styles.heading}>Plantings</Text>
      {canAdd ? (
        <Button
          label="Add planting"
          onPress={() => router.push(`/garden-beds/${gardenBedId}/plantings/new`)}
        />
      ) : null}

      {plantings.error ? (
        <LoadFailed message={plantings.error.message} onRetry={plantings.reload} />
      ) : null}
      {!plantings.items && !plantings.error ? <LoadingNote label="Loading plantings…" /> : null}
      {plantings.items?.length === 0 ? (
        <Text style={styles.empty}>
          {canAdd ? "No plantings yet. Add one to start its history." : "No plantings yet."}
        </Text>
      ) : null}
      {plantings.items?.map((planting) =>
        canEdit ? (
          <LinkCard
            key={planting.id}
            label={`Edit ${planting.cropName}`}
            onPress={() => router.push(`/plantings/${planting.id}/edit`)}
          >
            <PlantingSummary planting={planting} />
          </LinkCard>
        ) : (
          <Card key={planting.id}>
            <PlantingSummary planting={planting} />
          </Card>
        ),
      )}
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
  heading: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  name: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  details: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
});
