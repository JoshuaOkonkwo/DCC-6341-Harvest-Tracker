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

import { listOrganizations } from "./api";
import { OrganizationThumbnail } from "./organization-art";
import { membersLabel } from "./organization-form";

const loadPage = (cursor?: string) => listOrganizations({ cursor });

// The organizations the person belongs to, and a way to create one. Creating one is rare, so it
// sits in the header as a compact action, except when the list is empty: then it is the one thing
// to do, and the empty state offers it as the main button instead.
export function OrganizationsScreen() {
  const router = useRouter();
  const organizations = usePagedResource(loadPage);
  useRefreshOnFocus(organizations.reload);
  const create = () => router.push("/organizations/new");
  const isEmpty = organizations.items?.length === 0;

  const header = (
    <PageHeader
      title="Organizations"
      action={
        organizations.items && !isEmpty
          ? { label: "New", accessibilityLabel: "Create organization", onPress: create }
          : undefined
      }
    />
  );

  if (organizations.error && !organizations.items) {
    return (
      <Screen header={header}>
        <LoadFailed message={organizations.error.message} onRetry={organizations.reload} />
      </Screen>
    );
  }

  if (!organizations.items) {
    return (
      <Screen header={header}>
        <LoadingNote label="Loading organizations…" />
      </Screen>
    );
  }

  return (
    <Screen header={header}>
      {/* A refresh that failed. The organizations below are from before it. */}
      {organizations.error ? (
        <LoadFailed message={organizations.error.message} onRetry={organizations.reload} />
      ) : null}
      {isEmpty ? (
        <Card>
          <Text accessibilityRole="header" style={styles.emptyTitle}>
            No organizations yet
          </Text>
          <Text style={styles.emptyText}>
            Create one to share gardens with other people and decide what each of them can do.
          </Text>
          <Button label="Create organization" onPress={create} />
        </Card>
      ) : null}
      {organizations.items.map((organization) => (
        <LinkCard
          key={organization.id}
          testID={`organization-${organization.id}`}
          label={`Open ${organization.name}`}
          onPress={() => router.push(`/organizations/${organization.id}`)}
        >
          <View style={styles.row}>
            <OrganizationThumbnail name={organization.name} size={48} />
            <View style={styles.rowText}>
              {/* Two lines at most here; the organization's own page shows the whole name. */}
              <Text style={styles.name} numberOfLines={2}>
                {organization.name}
              </Text>
              <Text style={styles.context}>{membersLabel(organization)}</Text>
              <View style={styles.pills}>
                <Pill label={organization.role.name} />
                {organization.organizationType === "educational" ? (
                  <Pill label="Educational" tone="quiet" />
                ) : null}
              </View>
            </View>
          </View>
        </LinkCard>
      ))}
      {organizations.moreError ? <ErrorNote message={organizations.moreError} /> : null}
      {organizations.hasMore ? (
        <Button
          label="Show more organizations"
          variant="secondary"
          loading={organizations.loadingMore}
          onPress={organizations.showMore}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  context: { color: Palette.secondaryText, fontSize: 12 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  rowText: { flex: 1, gap: 4 },
  pills: { flexDirection: "row", gap: 6, marginTop: 2 },
  emptyTitle: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  emptyText: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
