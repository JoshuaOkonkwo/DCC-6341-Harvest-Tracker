import { Ionicons } from "@react-native-vector-icons/ionicons";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedReaction,
  useAnimatedRef,
  useDerivedValue,
  useScrollOffset,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { ErrorNote } from "@/components/ui/error-note";
import { LinkCard } from "@/components/ui/link-card";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Pill } from "@/components/ui/pill";
import { PullProvider, usePullToRefresh } from "@/components/ui/pull-to-refresh";
import { SectionHeader } from "@/components/ui/section-header";
import { SuccessNote } from "@/components/ui/success-note";
import { Palette } from "@/constants/palette";
import { ClassesSection } from "@/features/classrooms/classes-section";
import { listGardens } from "@/features/gardens/api";
import { organizationFlashKey, useFlash } from "@/hooks/use-flash";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";

import { getOrganization } from "./api";
import { OrganizationBanner, OrganizationThumbnail } from "./organization-art";
import { membersLabel, typeLabel } from "./organization-form";
import { OrganizationTopBar, TOP_BAR_HEIGHT } from "./organization-top-bar";

// Same as Screen's, so the page lines up with the rest of the app on wide screens.
const MAX_CONTENT_WIDTH = 800;
// Descriptions longer than this start folded to three lines.
const LONG_DESCRIPTION = 160;
const THUMBNAIL = 76;

// One organization, laid out like a Facebook group: its banner and name at the top, then its
// gardens, which are what the page is for. Managing it (members, invites, settings) is one tap away
// behind the details button in the top bar, so a long list of gardens never pushes it out of reach.
export function OrganizationScreen({ organizationId }: { organizationId: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const load = useCallback(() => getOrganization(organizationId), [organizationId]);
  const organization = useResource(load);
  const loadGardens = useCallback(
    (cursor?: string) => listGardens({ cursor, organizationId }),
    [organizationId],
  );
  const gardens = usePagedResource(loadGardens);

  const flash = useFlash(organizationFlashKey(organizationId));
  // An educational organization's page has its gardens and its classes, one at a time.
  const [tab, setTab] = useState<"gardens" | "classes">("gardens");

  const { reload: reloadOrganization } = organization;
  const { reload: reloadGardens } = gardens;
  const refresh = useCallback(() => {
    reloadOrganization();
    reloadGardens();
  }, [reloadOrganization, reloadGardens]);
  useRefreshOnFocus(refresh);
  // The page draws its own scroll view, under its own top bar, so it sets up pulling down itself.
  const { refreshControl, context: pullContext } = usePullToRefresh(
    [organization, gardens],
    insets.top + TOP_BAR_HEIGHT,
  );

  // How far the page has scrolled decides how solid the top bar is: see-through over the banner,
  // solid once the banner has gone under it.
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const offset = useScrollOffset(scrollRef);
  const [bannerHeight, setBannerHeight] = useState(0);
  const barBottom = insets.top + TOP_BAR_HEIGHT;
  const progress = useDerivedValue(() =>
    bannerHeight === 0
      ? 0
      : interpolate(
          offset.value,
          [bannerHeight - barBottom - 32, bannerHeight - barBottom],
          [0, 1],
          Extrapolation.CLAMP,
        ),
  );
  // Light status bar text over the dark banner, dark once the bar is solid.
  const [overBanner, setOverBanner] = useState(true);
  useAnimatedReaction(
    () => progress.value < 0.5,
    (now, before) => {
      if (now !== before) scheduleOnRN(setOverBanner, now);
    },
  );
  const solid = useSharedValue(1);

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/organizations");
  };

  // Until the organization has loaded there is no banner, so the bar is solid from the start.
  if (!organization.data) {
    return (
      <View style={styles.page}>
        <StatusBar style="dark" />
        <View style={[styles.body, { paddingTop: barBottom + 16 }]}>
          {organization.error ? (
            <LoadFailed message={organization.error.message} onRetry={organization.reload} />
          ) : (
            <LoadingNote label="Loading organization…" />
          )}
        </View>
        <OrganizationTopBar title="" progress={solid} onBack={back} />
      </View>
    );
  }

  const org = organization.data;
  const educational = org.organizationType === "educational";
  const canManage = org.capabilities.includes("manage_members");
  const canCreateGardens = org.capabilities.includes("create_garden");
  const showDetails = () => router.push(`/organizations/${organizationId}/details`);
  const invite = () => router.push(`/organizations/${organizationId}/invites`);
  const createGarden = () => router.push(`/gardens/new?organizationId=${organizationId}`);

  return (
    <View style={styles.page}>
      <StatusBar style={overBanner ? "light" : "dark"} />
      <Animated.ScrollView
        ref={scrollRef}
        scrollEventThrottle={16}
        style={styles.page}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        refreshControl={refreshControl}
      >
        <View onLayout={(event) => setBannerHeight(event.nativeEvent.layout.height)}>
          <OrganizationBanner />
        </View>

        <View style={styles.body}>
          <View style={styles.identity}>
            <View style={styles.thumbnailFrame}>
              <OrganizationThumbnail name={org.name} size={THUMBNAIL} />
            </View>
            {/* The whole name, wrapped: this is the one place someone needs all of it. */}
            <Text accessibilityRole="header" style={styles.name}>
              {org.name}
            </Text>
            <Text style={styles.context}>
              {`${typeLabel(org.organizationType)} · ${membersLabel(org)}`}
            </Text>
            <Pill label={`You: ${org.role.name}`} />
            {org.description ? <Description text={org.description} /> : null}
          </View>

          {/* Below the thumbnail, which overlaps the top of this section. */}
          {flash.message ? <SuccessNote message={flash.message} /> : null}

          {/* A refresh that failed. What's shown is from before it. */}
          {organization.error ? (
            <LoadFailed message={organization.error.message} onRetry={organization.reload} />
          ) : null}

          {canManage && org.memberCount === 1 ? (
            <Card testID="invite-nudge">
              <View style={styles.nudgeHeading}>
                <Ionicons name="people-outline" size={24} color={Palette.actionGreen} />
                <Text style={styles.nudgeTitle}>{"You're the only member so far"}</Text>
              </View>
              <Text style={styles.nudgeText}>
                Invite people to share these gardens. You choose what each of them can do.
              </Text>
              <Button label="Invite people" icon="person-add-outline" onPress={invite} />
            </Card>
          ) : null}

          {educational ? (
            <View accessibilityRole="radiogroup" style={styles.tabs}>
              <Chip
                label="Gardens"
                role="radio"
                selected={tab === "gardens"}
                onPress={() => setTab("gardens")}
              />
              <Chip
                label="Classes"
                role="radio"
                selected={tab === "classes"}
                onPress={() => setTab("classes")}
              />
            </View>
          ) : null}

          {educational && tab === "classes" ? (
            <PullProvider value={pullContext}>
              <ClassesSection organizationId={organizationId} capabilities={org.capabilities} />
            </PullProvider>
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
        </View>
      </Animated.ScrollView>

      <OrganizationTopBar
        title={org.name}
        progress={progress}
        onBack={back}
        onDetails={showDetails}
        onInvite={canManage ? invite : undefined}
      />
    </View>
  );
}

function Description({ text }: { text: string }) {
  const long = text.length > LONG_DESCRIPTION;
  const [expanded, setExpanded] = useState(false);

  return (
    <View style={styles.description}>
      <Text style={styles.descriptionText} numberOfLines={long && !expanded ? 3 : undefined}>
        {text}
      </Text>
      {long ? (
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setExpanded(!expanded)}>
          <Text style={styles.more}>{expanded ? "Show less" : "Show more"}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

type GardensProps = {
  gardens: ReturnType<
    typeof usePagedResource<{ id: string; name: string; description: string | null }>
  >;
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
      {gardens.items.map((garden) => (
        <LinkCard
          key={garden.id}
          testID={`garden-${garden.id}`}
          label={`Open ${garden.name}`}
          onPress={() => onOpen(garden.id)}
        >
          <Text style={styles.gardenName} numberOfLines={2}>
            {garden.name}
          </Text>
          {garden.description ? (
            <Text style={styles.gardenDescription} numberOfLines={2}>
              {garden.description}
            </Text>
          ) : null}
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
    </>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Palette.pageBackground },
  body: {
    gap: 12,
    paddingHorizontal: 16,
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: "center",
  },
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
  more: { color: Palette.actionGreen, fontSize: 14, fontWeight: "600" },
  nudgeHeading: { flexDirection: "row", alignItems: "center", gap: 10 },
  nudgeTitle: { color: Palette.forest, fontSize: 14, fontWeight: "700" },
  nudgeText: { color: Palette.secondaryText, fontSize: 13, lineHeight: 19 },
  tabs: { flexDirection: "row", gap: 8, marginTop: 4 },
  empty: { gap: 12 },
  emptyText: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  gardenName: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  gardenDescription: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
