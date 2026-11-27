import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/components/ui/error-note";
import { LinkCard } from "@/components/ui/link-card";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { PageHeader } from "@/components/ui/page-header";
import { Pill } from "@/components/ui/pill";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";

import { listGardens } from "./api";
import { ownerLabel } from "./garden-form";

const loadPage = (cursor?: string) => listGardens({ cursor });

// The gardens the person can see: their own, and the organization gardens they can view. Creating
// one is the header's action, or the empty state's main button when there are none yet. The header's
// Scan action opens a bed from its QR code, so someone at the bed doesn't have to find it in the list.
export function GardensScreen() {
  const router = useRouter();
  const gardens = usePagedResource(loadPage);
  useRefreshOnFocus(gardens.reload);
  const create = () => router.push("/gardens/new");
  const isEmpty = gardens.items?.length === 0;

  const header = (
    <PageHeader
      title="Gardens"
      secondaryAction={{
        icon: "qr-code-outline",
        label: "Scan",
        accessibilityLabel: "Scan a bed's QR code",
        onPress: () => router.push("/scan"),
      }}
      action={
        gardens.items && !isEmpty
          ? { label: "New", accessibilityLabel: "Create garden", onPress: create }
          : undefined
      }
    />
  );

  if (gardens.error && !gardens.items) {
    return (
      <Screen header={header}>
        <LoadFailed message={gardens.error.message} onRetry={gardens.reload} />
      </Screen>
    );
  }

  if (!gardens.items) {
    return (
      <Screen header={header}>
        <LoadingNote label="Loading gardens…" />
      </Screen>
    );
  }

  return (
    <Screen header={header} refresh={[gardens]}>
      {/* A refresh that failed. The gardens below are from before it. */}
      {gardens.error ? (
        <LoadFailed message={gardens.error.message} onRetry={gardens.reload} />
      ) : null}
      {isEmpty ? (
        <Card>
          <Text accessibilityRole="header" style={styles.emptyTitle}>
            No gardens yet
          </Text>
          <Text style={styles.emptyText}>
            Create one to start tracking what you grow. You can add beds to it next.
          </Text>
          <Button label="Create garden" onPress={create} />
        </Card>
      ) : null}
      {gardens.items.map((garden) => (
        <LinkCard
          key={garden.id}
          testID={`garden-${garden.id}`}
          label={`Open ${garden.name}`}
          onPress={() => router.push(`/gardens/${garden.id}`)}
        >
          <Text style={styles.name}>{garden.name}</Text>
          {garden.description ? (
            <Text style={styles.description} numberOfLines={2}>
              {garden.description}
            </Text>
          ) : null}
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
  emptyTitle: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  emptyText: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
