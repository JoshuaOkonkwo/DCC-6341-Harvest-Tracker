import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LinkCard } from "@/components/ui/link-card";
import { LoadingNote } from "@/components/ui/loading-note";
import { Pill } from "@/components/ui/pill";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { SuccessNote } from "@/components/ui/success-note";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";

import { isNotFound, isViewOnly, NotFoundScreen, ViewOnlyNote } from "./access-notes";
import { deleteGarden, getGarden, listGardenBeds, updateGarden } from "./api";
import { gardenChangesFrom, ownerLabel } from "./garden-form";
import { NameDescriptionForm, type FormValues } from "./name-description-form";
import type { Garden } from "./types";

type Mode = "viewing" | "editing" | "confirming-delete";

// One garden: its beds, each of which opens to its own grid of plantings. Whoever holds
// edit_garden can also edit or delete it, and whoever holds manage_permissions can change who can
// access it. Actions the person's capabilities don't include are left out. The API refuses them
// anyway.
export function GardenScreen({ gardenId }: { gardenId: string }) {
  const router = useRouter();
  const loadGarden = useCallback(() => getGarden(gardenId), [gardenId]);
  const loadBeds = useCallback(
    (cursor?: string) => listGardenBeds(gardenId, { cursor }),
    [gardenId],
  );
  const garden = useResource(loadGarden);
  const beds = usePagedResource(loadBeds);
  const deleting = useAction();
  const [mode, setMode] = useState<Mode>("viewing");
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
    const changes = gardenChangesFrom(current!, {
      name: values.name,
      description: values.description,
      isPublic: values.isPublic ?? current!.isPublic,
    });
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
    if (await deleting.run(() => deleteGarden(gardenId))) {
      if (router.canGoBack()) router.back();
      else router.replace("/gardens");
    }
  }

  return (
    <Screen refresh={mode === "viewing" ? [pullable, beds] : undefined}>
      {justSaved ? <SuccessNote message="Changes saved." /> : null}

      {mode === "editing" ? (
        <Card>
          <NameDescriptionForm
            noun="garden"
            initialName={current.name}
            initialDescription={current.description ?? ""}
            initialPublic={current.isPublic}
            submitLabel="Save changes"
            onSubmit={save}
            onCancel={() => setMode("viewing")}
          />
        </Card>
      ) : (
        <Card>
          <Text style={styles.title}>{current.name}</Text>
          {current.description ? (
            <Text style={styles.description}>{current.description}</Text>
          ) : null}
          <View style={styles.pills}>
            <Pill label={ownerLabel(current)} />
            {current.isPublic ? <Pill label="Public" tone="quiet" /> : null}
          </View>
          {isViewOnly(current.capabilities) ? <ViewOnlyNote /> : null}
          {organizationId && canManageAccess ? (
            <Button
              label="Who can access this garden"
              variant="secondary"
              onPress={() =>
                router.push(`/gardens/${gardenId}/access?organizationId=${organizationId}`)
              }
            />
          ) : null}
          {mode === "viewing" && canManage ? (
            <View style={styles.actions}>
              <Button
                label="Edit garden"
                variant="secondary"
                onPress={() => {
                  setJustSaved(false);
                  setMode("editing");
                }}
              />
              <Button
                label="Delete garden"
                variant="destructive"
                onPress={() => {
                  deleting.clearError();
                  setMode("confirming-delete");
                }}
              />
            </View>
          ) : null}
        </Card>
      )}

      {mode === "confirming-delete" ? (
        <Card>
          <ConfirmPanel
            question={`Delete ${current.name}? This also deletes all its beds and everything recorded in them, and it can't be undone.`}
            confirmLabel="Yes, delete"
            confirmAccessibilityLabel={`Yes, delete ${current.name}`}
            cancelAccessibilityLabel={`Cancel deleting ${current.name}`}
            busy={deleting.busy}
            onConfirm={remove}
            onCancel={() => setMode("viewing")}
          />
          {deleting.error ? <ErrorNote message={deleting.error} /> : null}
        </Card>
      ) : null}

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
          ) : null}
          {beds.items.map((bed) => (
            <LinkCard
              key={bed.id}
              label={`Open ${bed.name}`}
              onPress={() => router.push(`/garden-beds/${bed.id}`)}
            >
              <Text style={styles.bedName}>{bed.name}</Text>
              {bed.description ? (
                <Text style={styles.description} numberOfLines={2}>
                  {bed.description}
                </Text>
              ) : null}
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
  description: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  pills: { flexDirection: "row", gap: 6 },
  actions: { gap: 8 },
  empty: { color: Palette.secondaryText, fontSize: 14, textAlign: "center" },
  emptyBox: { gap: 12, padding: 16 },
  bedName: { color: Palette.forest, fontSize: 16, fontWeight: "700" },
});
