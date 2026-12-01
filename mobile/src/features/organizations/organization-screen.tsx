import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { SectionHeader } from "@/components/ui/section-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SuccessNote } from "@/components/ui/success-note";
import { ExpandableText } from "@/components/ui/expandable-text";
import { Palette } from "@/constants/palette";
import { ClassesSection } from "@/features/classrooms/classes-section";
import { listGardens } from "@/features/gardens/api";
import { GardenRows } from "@/features/gardens/garden-rows";
import type { GardenListItem } from "@/features/gardens/types";
import { organizationFlashKey, useFlash } from "@/hooks/use-flash";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";

import { getOrganization, getOrganizationMonth } from "./api";
import { BannerPage } from "./banner-page";
import { MonthStrip } from "./month-strip";
import { OrganizationBanner, OrganizationThumbnail } from "./organization-art";
import { membersLabel } from "./organization-form";

const THUMBNAIL = 76;

// One organization, laid out like a Facebook group: its banner and name at the top, then its
// gardens, which are what the page is for. The top bar opens the organization's own page (members,
// invites, settings, what it is, and leaving): a gear for people who manage it, an ⓘ for everyone
// else. Either stays in reach however long the list of gardens gets.
export function OrganizationScreen({ organizationId }: { organizationId: string }) {
  const router = useRouter();

  const load = useCallback(() => getOrganization(organizationId), [organizationId]);
  const organization = useResource(load);
  const loadGardens = useCallback(
    (cursor?: string) => listGardens({ cursor, organizationId }),
    [organizationId],
  );
  const gardens = usePagedResource(loadGardens);
  const loadMonth = useCallback(() => getOrganizationMonth(organizationId), [organizationId]);
  const month = useResource(loadMonth);

  const flash = useFlash(organizationFlashKey(organizationId));
  // An educational organization's page has its gardens and its classes, one at a time.
  const [tab, setTab] = useState<"gardens" | "classes">("gardens");

  const { reload: reloadOrganization } = organization;
  const { reload: reloadGardens } = gardens;
  const { reload: reloadMonth } = month;
  const refresh = useCallback(() => {
    reloadOrganization();
    reloadGardens();
    reloadMonth();
  }, [reloadOrganization, reloadGardens, reloadMonth]);
  useRefreshOnFocus(refresh);

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/organizations");
  };

  const org = organization.data;
  if (!org) {
    return (
      <BannerPage refresh={[]} bar={{ title: "", onBack: back }}>
        {organization.error ? (
          <LoadFailed message={organization.error.message} onRetry={organization.reload} />
        ) : (
          <LoadingNote label="Loading organization…" />
        )}
      </BannerPage>
    );
  }

  const educational = org.organizationType === "educational";
  const canManage = org.capabilities.includes("manage_members");
  const canChangeSettings = org.capabilities.includes("manage_organization");
  const canCreateGardens = org.capabilities.includes("create_garden");
  const invite = () => router.push(`/organizations/${organizationId}/invites`);
  const showDetails = () => router.push(`/organizations/${organizationId}/details`);
  const createGarden = () => router.push(`/gardens/new?organizationId=${organizationId}`);
  const managesSomething = canManage || canChangeSettings;

  return (
    <BannerPage
      banner={<OrganizationBanner organization={org} />}
      refresh={[organization, gardens, month]}
      bar={{
        title: org.name,
        onBack: back,
        onOptions: managesSomething ? showDetails : undefined,
        onAbout: managesSomething ? undefined : showDetails,
        onInvite: canManage ? invite : undefined,
      }}
    >
      <View style={styles.identity}>
        <View style={styles.thumbnailFrame}>
          <OrganizationThumbnail organization={org} size={THUMBNAIL} />
        </View>
        {/* The whole name, wrapped: this is the one place someone needs all of it. */}
        <Text accessibilityRole="header" style={styles.name}>
          {org.name}
        </Text>
        <Text style={styles.context}>{membersLabel(org)}</Text>
        {org.description ? (
          <View style={styles.description}>
            <ExpandableText text={org.description} style={styles.descriptionText} />
          </View>
        ) : null}
      </View>

      {/* Below the thumbnail, which overlaps the top of this section. */}
      {flash.message ? <SuccessNote message={flash.message} /> : null}

      {/* A refresh that failed. What's shown is from before it. */}
      {organization.error ? (
        <LoadFailed message={organization.error.message} onRetry={organization.reload} />
      ) : null}

      {canManage && org.memberCount === 1 ? (
        <View testID="invite-nudge" style={styles.nudge}>
          <Text style={styles.nudgeText}>{"You're the only member."}</Text>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Invite people"
            hitSlop={8}
            onPress={invite}
            style={({ pressed }) => [styles.nudgeLink, pressed && styles.pressed]}
          >
            <Ionicons name="person-add-outline" size={17} color={Palette.deepGreen} />
            <Text style={styles.nudgeLinkText}>Invite people</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Extra to the page: if it can't load, it's simply left out. */}
      {month.data ? <MonthStrip month={month.data} /> : null}

      {/* The organization's discussion board: posts and photos from its members. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open the discussion board"
        onPress={() => router.push(`/organizations/${organizationId}/discussion`)}
        style={({ pressed }) => [styles.discussion, pressed && styles.discussionPressed]}
      >
        <View style={styles.discussionIcon}>
          <Ionicons name="chatbubbles-outline" size={20} color={Palette.deepGreen} />
        </View>
        <View style={styles.discussionText}>
          <Text style={styles.discussionTitle}>Discussion</Text>
          <Text style={styles.discussionDetail}>Posts, questions, and photos from members</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={Palette.subtleIcon} />
      </Pressable>

      {educational ? (
        <View style={styles.tabs}>
          <SegmentedControl
            label="Show"
            options={[
              { value: "gardens", label: "Gardens" },
              { value: "classes", label: "Classes" },
            ]}
            value={tab}
            onChange={setTab}
          />
        </View>
      ) : null}

      {educational && tab === "classes" ? (
        <ClassesSection organizationId={organizationId} capabilities={org.capabilities} />
      ) : (
        <>
          <SectionHeader
            title="Gardens"
            action={
              canCreateGardens && gardens.items && gardens.items.length > 0
                ? { label: "New", accessibilityLabel: "Create garden", onPress: createGarden }
                : undefined
            }
          />
          <Gardens
            gardens={gardens}
            canCreate={canCreateGardens}
            onCreate={createGarden}
            onOpen={(gardenId) => router.push(`/gardens/${gardenId}`)}
          />
        </>
      )}
    </BannerPage>
  );
}

type GardensProps = {
  gardens: ReturnType<typeof usePagedResource<GardenListItem>>;
  canCreate: boolean;
  onCreate: () => void;
  onOpen: (gardenId: string) => void;
};

// The organization's gardens the person can see.
function Gardens({ gardens, canCreate, onCreate, onOpen }: GardensProps) {
  if (gardens.error && !gardens.items) {
    return <LoadFailed message={gardens.error.message} onRetry={gardens.reload} />;
  }
  if (!gardens.items) return <LoadingNote label="Loading gardens…" />;

  return (
    <>
      {gardens.error ? (
        <LoadFailed message={gardens.error.message} onRetry={gardens.reload} />
      ) : null}
      {gardens.items.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>
            {canCreate
              ? "No gardens yet. Add one so members have somewhere to record what they grow."
              : "There aren't any gardens here that you can see yet."}
          </Text>
          {canCreate ? <Button label="Create garden" onPress={onCreate} /> : null}
        </View>
      ) : null}
      {gardens.items.length > 0 ? <GardenRows gardens={gardens.items} onOpen={onOpen} /> : null}
      {gardens.moreError ? <ErrorNote message={gardens.moreError} /> : null}
      {gardens.hasMore ? (
        <Button
          label="Show more gardens"
          variant="secondary"
          loading={gardens.loadingMore}
          onPress={gardens.showMore}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  identity: { gap: 6 },
  // Overlaps the banner's bottom edge, with a white rim so it stands off it.
  thumbnailFrame: {
    alignSelf: "flex-start",
    marginTop: -THUMBNAIL / 2,
    marginBottom: 4,
    padding: 3,
    borderRadius: THUMBNAIL * 0.25 + 3,
    backgroundColor: Palette.white,
  },
  name: { color: Palette.forest, fontSize: 22, fontWeight: "700" },
  context: { color: Palette.secondaryText, fontSize: 13 },
  description: { gap: 2, marginTop: 4 },
  descriptionText: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  // Room below it, so the card that follows (Discussion, in a new organization with no This month
  // strip) doesn't sit tight under a plain line of text.
  nudge: {
    marginBottom: 8,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  nudgeText: { color: Palette.secondaryText, fontSize: 14 },
  nudgeLink: { flexDirection: "row", alignItems: "center", gap: 6 },
  nudgeLinkText: { color: Palette.deepGreen, fontSize: 14, fontWeight: "600" },
  pressed: { opacity: 0.6 },
  tabs: { marginTop: 4 },
  discussion: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.white,
  },
  discussionPressed: { backgroundColor: Palette.paleGreen },
  discussionIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Palette.paleGreen,
  },
  discussionText: { flex: 1, gap: 2 },
  discussionTitle: { color: Palette.forest, fontSize: 15, fontWeight: "700" },
  discussionDetail: { color: Palette.secondaryText, fontSize: 13 },
  empty: { gap: 12 },
  emptyText: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
