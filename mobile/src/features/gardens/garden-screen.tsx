import { useRouter } from "expo-router";
import { useCallback } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/components/ui/error-note";
import { LinkCard } from "@/components/ui/link-card";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Pill } from "@/components/ui/pill";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";

import { getGarden, listGardenBeds } from "./api";
import { ownerLabel } from "./garden-form";

// One garden and its beds. Actions the person's capabilities don't include are left out. The API
// refuses them anyway.
export function GardenScreen({ gardenId }: { gardenId: string }) {
  const router = useRouter();
  const loadGarden = useCallback(() => getGarden(gardenId), [gardenId]);
  const loadBeds = useCallback(
    (cursor?: string) => listGardenBeds(gardenId, { cursor }),
    [gardenId],
  );
  const garden = useResource(loadGarden);
  const beds = usePagedResource(loadBeds);

  const { reload: reloadGarden } = garden;
  const { reload: reloadBeds } = beds;
  const refresh = useCallback(() => {
    reloadGarden();
    reloadBeds();
  }, [reloadGarden, reloadBeds]);
  useRefreshOnFocus(refresh);

  if (garden.error && !garden.data) {
    return (
      <Screen>
        <LoadFailed message={garden.error.message} onRetry={garden.reload} />
      </Screen>
    );
  }

  if (!garden.data) {
    return (
      <Screen>
        <LoadingNote label="Loading garden…" />
      </Screen>
    );
  }

  const canAddBeds = garden.data.capabilities.includes("create_bed");
  const { organizationId } = garden.data;

  return (
    <Screen>
      <Card>
        <Text style={styles.title}>{garden.data.name}</Text>
        {garden.data.description ? (
          <Text style={styles.description}>{garden.data.description}</Text>
        ) : null}
        <View style={styles.pills}>
          <Pill label={ownerLabel(garden.data)} />
        </View>
        {organizationId ? (
          <Button
            label="Who can access this garden"
            variant="secondary"
            onPress={() =>
              router.push(`/gardens/${gardenId}/access?organizationId=${organizationId}`)
            }
          />
        ) : null}
      </Card>

      <Text style={styles.heading}>Beds</Text>
      {canAddBeds ? (
        <Button
          label="Add bed"
          onPress={() => router.push(`/gardens/${gardenId}/garden-beds/new`)}
        />
      ) : null}

      {beds.error && !beds.items ? (
        <LoadFailed message={beds.error.message} onRetry={beds.reload} />
      ) : null}
      {!beds.items && !beds.error ? <LoadingNote label="Loading beds…" /> : null}
      {beds.items ? (
        <>
          {/* A refresh that failed. The beds below are from before it. */}
          {beds.error ? <LoadFailed message={beds.error.message} onRetry={beds.reload} /> : null}
          {beds.items.length === 0 ? (
            <Text style={styles.empty}>
              {canAddBeds
                ? "No beds yet. Add one to start recording what you grow."
                : "No beds yet."}
            </Text>
          ) : null}
          {beds.items.map((bed) => (
            <LinkCard
              key={bed.id}
              testID={`bed-${bed.id}`}
              label={`Open ${bed.name}`}
              onPress={() => router.push(`/garden-beds/${bed.id}`)}
            >
              <Text style={styles.bedName}>{bed.name}</Text>
              {bed.description ? <Text style={styles.description}>{bed.description}</Text> : null}
            </LinkCard>
          ))}
          {beds.moreError ? <ErrorNote message={beds.moreError} /> : null}
          {beds.hasMore ? (
            <Button
              label="Show more beds"
              variant="secondary"
              loading={beds.loadingMore}
              onPress={beds.showMore}
            />
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: Palette.forest, fontSize: 22, fontWeight: "500" },
  heading: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  bedName: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  description: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  pills: { flexDirection: "row", gap: 6 },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
});
