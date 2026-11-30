import { Ionicons } from "@react-native-vector-icons/ionicons";
import { Stack, useRouter } from "expo-router";
import { Fragment, useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { ExpandableText } from "@/components/ui/expandable-text";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { OptionsButton, OptionsMenu, type MenuOption } from "@/components/ui/options-menu";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { SuccessNote } from "@/components/ui/success-note";
import { automaticColor, knownColor } from "@/constants/card-colors";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";

import { isNotFound, isViewOnly, NotFoundScreen, ViewOnlyNote } from "./access-notes";
import { deleteGarden, getGarden, listGardenBeds, updateGarden } from "./api";
import { BedMiniGrid, spacesPlanted } from "./bed-mini-grid";
import { gardenChangesFrom } from "./garden-form";
import { GardenSquare } from "./garden-square";
import { NameDescriptionForm, type FormValues } from "./name-description-form";
import type { Garden, GardenBedListItem } from "./types";

type Mode = "viewing" | "editing";
// The options menu: shut, open, or asking to confirm deleting the garden.
type Menu = "closed" | "open" | "confirmDelete";

// One garden: its beds, each of which opens to its own grid of plantings. The gear in the top bar
// holds what changes the garden itself: Edit garden and Delete for whoever holds edit_garden, and
// Who can access for whoever holds manage_permissions. Actions the person's capabilities don't
// include are left out. The API refuses them anyway.
export function GardenScreen({ gardenId }: { gardenId: string }) {
  const router = useRouter();
  const loadGarden = useCallback(() => getGarden(gardenId), [gardenId]);
  const loadBeds = useCallback(
    (cursor?: string) => listGardenBeds(gardenId, { cursor }),
    [gardenId],
  );
  const garden = useResource(loadGarden);
  const beds = usePagedResource(loadBeds);
  const [mode, setMode] = useState<Mode>("viewing");
  const [menu, setMenu] = useState<Menu>("closed");
  const removing = useAction();
  // The garden as the server returned it after a save, which is newer than what was first loaded.
  const [saved, setSaved] = useState<Garden>();
  const [justSaved, setJustSaved] = useState(false);

  const { reload: reloadGarden } = garden;
  const { reload: reloadBeds } = beds;
  const refresh = useCallback(() => {
    setSaved(undefined);
    reloadGarden();
    reloadBeds();
  }, [reloadGarden, reloadBeds]);
  useRefreshOnFocus(refresh);
  // Pulling down shows the garden as it is now, not as it was saved here.
  const pullable = {
    refresh: () => {
      setSaved(undefined);
      garden.refresh();
    },
    refreshing: garden.refreshing,
  };

  const current = saved ?? garden.data;

  const gone = [garden.error, beds.error].find(isNotFound);
  if (gone) return <NotFoundScreen message={gone.message} />;

  if (garden.error && !current) {
    return (
      <Screen>
        <LoadFailed message={garden.error.message} onRetry={garden.reload} />
      </Screen>
    );
  }

  if (!current) {
    return (
      <Screen>
        <LoadingNote label="Loading garden…" />
      </Screen>
    );
  }

  const canAddBeds = current.capabilities.includes("create_bed");
  const canManage = current.capabilities.includes("edit_garden");
  const canManageAccess = current.capabilities.includes("manage_permissions");
  const { organizationId } = current;

  // Only what changed is sent. If nothing did, the form just closes: there is nothing to save.
  async function save(values: FormValues) {
    const changes = gardenChangesFrom(
      { ...current!, shownColor: current!.color ?? automaticColor(current!.id) },
      {
        name: values.name,
        description: values.description,
        isPublic: values.isPublic ?? current!.isPublic,
        color: values.color,
      },
    );
    if (Object.keys(changes).length === 0) {
      setMode("viewing");
      return;
    }
    setSaved(await updateGarden(gardenId, changes));
    setJustSaved(true);
    setMode("viewing");
  }

  // Goes back to where the garden was opened from, which refreshes itself. A garden opened without
  // one underneath (a link) opens the list of gardens instead.
  async function remove() {
    await deleteGarden(gardenId);
    setMenu("closed");
    if (router.canGoBack()) router.back();
    else router.replace("/gardens");
  }

  const options: MenuOption[] = [];
  if (canManage) {
    options.push({
      label: "Edit garden",
      onPress: () => {
        setMenu("closed");
        setJustSaved(false);
        setMode("editing");
      },
    });
  }
  if (organizationId && canManageAccess) {
    options.push({
      label: "Who can access",
      onPress: () => {
        setMenu("closed");
        router.push(`/gardens/${gardenId}/access?organizationId=${organizationId}`);
      },
    });
  }
  if (canManage) {
    options.push({
      label: "Delete garden",
      destructive: true,
      onPress: () => {
        removing.clearError();
        setMenu("confirmDelete");
      },
    });
  }
  const hasOptions = mode === "viewing" && options.length > 0;

  return (
    <Screen refresh={mode === "viewing" ? [pullable, beds] : undefined}>
      <Stack.Screen
        options={{
          headerRight: hasOptions
            ? () => <OptionsButton label="Garden options" onPress={() => setMenu("open")} />
            : undefined,
        }}
      />
      <OptionsMenu
        visible={menu !== "closed"}
        onClose={() => setMenu("closed")}
        title={current.name}
        options={options}
      >
        {menu === "confirmDelete" ? (
          <>
            <ConfirmPanel
              question={`Delete ${current.name}? This also deletes all its beds and everything recorded in them, and it can't be undone.`}
              confirmLabel="Yes, delete"
              confirmAccessibilityLabel="Yes, delete garden"
              cancelAccessibilityLabel="Don't delete garden"
              busy={removing.busy}
              onConfirm={() => void removing.run(remove)}
              onCancel={() => setMenu("open")}
            />
            {removing.error ? <ErrorNote message={removing.error} /> : null}
          </>
        ) : undefined}
      </OptionsMenu>

      {justSaved ? <SuccessNote message="Changes saved." /> : null}

      {mode === "editing" ? (
        <Card>
          <NameDescriptionForm
            noun="garden"
            initialName={current.name}
            initialDescription={current.description ?? ""}
            initialPublic={current.isPublic}
            initialColor={knownColor(current.color ?? automaticColor(current.id))}
            submitLabel="Save changes"
            onSubmit={save}
            onCancel={() => setMode("viewing")}
          />
        </Card>
      ) : (
        <GardenHeader
          garden={current}
          onOpenOrganization={(id) => router.push(`/organizations/${id}`)}
        />
      )}

      <SectionHeader
        title="Beds"
        action={
          canAddBeds && beds.items && beds.items.length > 0
            ? {
                label: "Add bed",
                accessibilityLabel: "Add bed",
                onPress: () => router.push(`/gardens/${gardenId}/garden-beds/new`),
              }
            : undefined
        }
      />

      {beds.error && !beds.items ? (
        <LoadFailed message={beds.error.message} onRetry={beds.reload} />
      ) : null}
      {!beds.items && !beds.error ? <LoadingNote label="Loading beds…" /> : null}
      {beds.items ? (
        <>
          {/* A refresh that failed. The beds below are from before it. */}
          {beds.error ? <LoadFailed message={beds.error.message} onRetry={beds.reload} /> : null}
          {beds.items.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.empty}>
                {canAddBeds
                  ? "No beds yet. Add one, then plan its plantings on its grid."
                  : "No beds yet."}
              </Text>
              {canAddBeds ? (
                <Button
                  label="Add bed"
                  onPress={() => router.push(`/gardens/${gardenId}/garden-beds/new`)}
                />
              ) : null}
            </View>
          ) : (
            <View style={styles.bedGroup}>
              {beds.items.map((bed, index) => (
                <Fragment key={bed.id}>
                  {index > 0 ? <View style={styles.divider} /> : null}
                  <BedRow bed={bed} onPress={() => router.push(`/garden-beds/${bed.id}`)} />
                </Fragment>
              ))}
            </View>
          )}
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

// Who a garden belongs to, as the page says it: the organization's name (which opens it), "Your
// garden", or, for someone viewing another person's public garden, only what kind it is.
function GardenOwner({
  garden,
  onOpenOrganization,
}: {
  garden: Garden;
  onOpenOrganization: (organizationId: string) => void;
}) {
  if (garden.organizationId && garden.organizationName) {
    const id = garden.organizationId;
    return (
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`Open ${garden.organizationName}`}
        hitSlop={8}
        onPress={() => onOpenOrganization(id)}
        style={({ pressed }) => [styles.ownerLink, pressed && styles.pressed]}
      >
        <Text numberOfLines={1} style={styles.ownerLinkText}>
          {garden.organizationName}
        </Text>
        <Ionicons name="chevron-forward" size={14} color={Palette.actionGreen} />
      </Pressable>
    );
  }
  if (garden.organizationId) return <Text style={styles.owner}>Organization garden</Text>;
  // Only a personal garden's owner can change it. Anyone else is looking at it by its public link.
  return (
    <Text style={styles.owner}>
      {garden.capabilities.includes("edit_garden") ? "Your garden" : "Personal garden"}
    </Text>
  );
}

// The top of the page: the garden's square and name, who it belongs to, whether anyone with the
// link can see it, and its description.
function GardenHeader({
  garden,
  onOpenOrganization,
}: {
  garden: Garden;
  onOpenOrganization: (organizationId: string) => void;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <GardenSquare garden={garden} size={52} />
        <View style={styles.titleText}>
          <Text accessibilityRole="header" style={styles.title}>
            {garden.name}
          </Text>
          <GardenOwner garden={garden} onOpenOrganization={onOpenOrganization} />
        </View>
      </View>
      {garden.isPublic ? (
        <View style={styles.publicRow}>
          <Ionicons name="globe-outline" size={16} color={Palette.secondaryText} />
          <Text style={styles.publicText}>Anyone with the link can view</Text>
        </View>
      ) : null}
      {garden.description ? (
        <ExpandableText text={garden.description} style={styles.description} />
      ) : null}
      {isViewOnly(garden.capabilities) ? <ViewOnlyNote /> : null}
    </View>
  );
}

// One bed in the garden's list: a picture of its grid, its name, and how full it is.
function BedRow({ bed, onPress }: { bed: GardenBedListItem; onPress: () => void }) {
  const fullness = spacesPlanted(bed.plantedCells.length, bed.gridRows, bed.gridColumns);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${bed.name}, ${fullness}`}
      onPress={onPress}
      style={({ pressed }) => [styles.bedRow, pressed && styles.bedRowPressed]}
    >
      <BedMiniGrid rows={bed.gridRows} columns={bed.gridColumns} plantedCells={bed.plantedCells} />
      <View style={styles.bedText}>
        <Text numberOfLines={2} style={styles.bedName}>
          {bed.name}
        </Text>
        <Text style={styles.bedFullness}>{fullness}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={Palette.subtleIcon} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { gap: 12, paddingTop: 4 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  titleText: { flex: 1, gap: 2, alignItems: "flex-start" },
  title: { color: Palette.forest, fontSize: 24, fontWeight: "600" },
  owner: { color: Palette.secondaryText, fontSize: 14 },
  ownerLink: { flexDirection: "row", alignItems: "center", gap: 2, maxWidth: "100%" },
  ownerLinkText: { flexShrink: 1, color: Palette.actionGreen, fontSize: 14, fontWeight: "600" },
  pressed: { opacity: 0.6 },
  publicRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  publicText: { color: Palette.secondaryText, fontSize: 14 },
  description: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center" },
  emptyBox: { gap: 12, padding: 16 },
  bedGroup: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    overflow: "hidden",
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: Palette.border, marginLeft: 84 },
  bedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  bedRowPressed: { backgroundColor: Palette.paleGreen },
  bedText: { flex: 1, gap: 2 },
  bedName: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
  bedFullness: { color: Palette.secondaryText, fontSize: 13 },
});
