import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/components/ui/error-note";
import { LinkCard } from "@/components/ui/link-card";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { PageHeader } from "@/components/ui/page-header";
import { Screen } from "@/components/ui/screen";
import { SuccessNote } from "@/components/ui/success-note";
import { Palette } from "@/constants/palette";
import { ORGANIZATIONS_FLASH_KEY, useFlash } from "@/hooks/use-flash";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";

import { listOrganizations } from "./api";
import { OrganizationThumbnail } from "./organization-art";
import { membersLabel } from "./organization-form";
import type { OrganizationView } from "./types";

const loadPage = (cursor?: string) => listOrganizations({ cursor });

// The organizations the person belongs to, and ways to create or join one. Those are rare, so they
// sit in the header as compact actions, except when the list is empty: then they are the things to
// do, and the empty state offers them as buttons instead.
export function OrganizationsScreen() {
  const router = useRouter();
  const organizations = usePagedResource(loadPage);
  const flash = useFlash(ORGANIZATIONS_FLASH_KEY);
  useRefreshOnFocus(organizations.reload);
  const create = () => router.push("/organizations/new");
  const join = () => router.push("/organizations/join");
  const isEmpty = organizations.items?.length === 0;

  const header = (
    <PageHeader
      title="Organizations"
      action={
        organizations.items && !isEmpty
          ? { label: "New", accessibilityLabel: "Create organization", onPress: create }
          : undefined
      }
      secondaryAction={
        organizations.items && !isEmpty
          ? {
              label: "Join",
              accessibilityLabel: "Join an organization with a code",
              onPress: join,
              icon: "enter-outline",
            }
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
    <Screen header={header} refresh={[organizations]}>
      {flash.message ? <SuccessNote message={flash.message} /> : null}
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
            Create one to share gardens with other people and decide what each of them can do, or
            join one with an invite code.
          </Text>
          <Button label="Create organization" onPress={create} />
          <Button
            label="Join with a code"
            accessibilityLabel="Join an organization with a code"
            variant="secondary"
            onPress={join}
          />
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
            <OrganizationThumbnail organization={organization} size={48} />
            <View style={styles.rowText}>
              {/* Two lines at most here; the organization's own page shows the whole name. */}
              <Text style={styles.name} numberOfLines={2}>
                {organization.name}
              </Text>
              <Text style={styles.context}>{factsOf(organization)}</Text>
            </View>
            <Text style={styles.role}>{placeOf(organization)}</Text>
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

// "Educational, 40 members", or just "3 of 25 members" for a standard organization.
function factsOf(organization: OrganizationView) {
  const members = membersLabel(organization);
  return organization.organizationType === "educational" ? `Educational, ${members}` : members;
}

// The person's place in the organization: "Owner" for its owner (who always holds the top role),
// otherwise their role.
function placeOf(organization: OrganizationView) {
  return organization.isOwner ? "Owner" : organization.role.name;
}

const styles = StyleSheet.create({
  name: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  context: { color: Palette.secondaryText, fontSize: 13 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  rowText: { flex: 1, gap: 3 },
  role: { color: Palette.secondaryText, fontSize: 14 },
  emptyTitle: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  emptyText: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
