import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { LinkCard } from "@/components/ui/link-card";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Pill } from "@/components/ui/pill";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";

import { listGardens } from "./api";
import { ownerLabel } from "./garden-form";

const loadPage = (cursor?: string) => listGardens({ cursor });

// The gardens the person can see: their own, and the organization gardens they can view.
export function GardensScreen() {
  const router = useRouter();
  const gardens = usePagedResource(loadPage);
  useRefreshOnFocus(gardens.reload);

  if (gardens.error && !gardens.items) {
    return (
      <Screen>
        <LoadFailed message={gardens.error.message} onRetry={gardens.reload} />
      </Screen>
    );
  }

  if (!gardens.items) {
    return (
      <Screen>
        <LoadingNote label="Loading gardens…" />
      </Screen>
    );
  }

  return (
    <Screen>
      <Button label="New garden" onPress={() => router.push("/gardens/new")} />
      {/* A refresh that failed. The gardens below are from before it. */}
      {gardens.error ? (
        <LoadFailed message={gardens.error.message} onRetry={gardens.reload} />
      ) : null}
      {gardens.items.length === 0 ? (
        <Text style={styles.empty}>
          {"You don't have any gardens yet. Create one to start tracking what you grow."}
        </Text>
      ) : null}
      {gardens.items.map((garden) => (
        <LinkCard
          key={garden.id}
          testID={`garden-${garden.id}`}
          label={`Open ${garden.name}`}
          onPress={() => router.push(`/gardens/${garden.id}`)}
        >
          <Text style={styles.name}>{garden.name}</Text>
          {garden.description ? <Text style={styles.description}>{garden.description}</Text> : null}
          <View style={styles.pills}>
            <Pill label={ownerLabel(garden)} />
          </View>
        </LinkCard>
      ))}
      {gardens.moreError ? <ErrorNote message={gardens.moreError} /> : null}
      {gardens.hasMore ? (
        <Button
          label="Show more gardens"
          variant="secondary"
          loading={gardens.loadingMore}
          onPress={gardens.showMore}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  description: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  pills: { flexDirection: "row", gap: 6 },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center", padding: 16 },
});
