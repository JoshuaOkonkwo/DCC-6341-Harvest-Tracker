import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { Fact, FactList } from "@/components/ui/fact-list";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { SuccessNote } from "@/components/ui/success-note";
import { Palette } from "@/constants/palette";
import { useAuth } from "@/contexts/AuthContext";
import { useAction } from "@/hooks/use-action";
import { bedFlashKey, leaveFlash, plantingFlashKey, useFlash } from "@/hooks/use-flash";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";
import { canChangeHarvest } from "@/features/harvests/harvest-form";
import { PlantingHarvests } from "@/features/harvests/planting-harvests";
import { GrowthStages } from "@/features/milestones/growth-stages";
import { canChangeObservation } from "@/features/observations/observation-form";
import { PlantingObservations } from "@/features/observations/planting-observations";
import { isNotFound, NotFoundScreen } from "@/features/gardens/access-notes";

import { deletePlanting, getPlanting, updatePlanting } from "./api";
import { cropCategoryLabel, plantingMethodLabel } from "./crop-types";
import { cellName, formatPlantedOn, plantingTitle, quantityLabel } from "./format";
import { PlantingPhotos } from "./planting-photos";

// One planting, for everyone who can see it: what was planted, when and how much, its notes, its
// growth stages, harvests, its observations, and its photos. Editing and deleting it take
// edit_planting, recording a harvest takes add_harvest (and changing one, edit_planting or having
// recorded it), marking a growth stage takes add_milestone, adding an observation takes
// add_observation, and adding a photo takes upload_photo; each is left out for people without it.
// The API refuses them anyway.
export function PlantingScreen({ plantingId }: { plantingId: string }) {
  const router = useRouter();
  const { session } = useAuth();
  const load = useCallback(() => getPlanting(plantingId), [plantingId]);
  const planting = useResource(load);
  const deleting = useAction();
  const finishing = useAction();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // Bumped after a photo is added, so the list shows it.
  // Bumped after a harvest is deleted here, so the growth stages show what it changed.
  const [harvestsVersion, setHarvestsVersion] = useState(0);
  const flash = useFlash(plantingFlashKey(plantingId));
  useRefreshOnFocus(planting.reload);

  if (isNotFound(planting.error)) return <NotFoundScreen message={planting.error.message} />;

  if (planting.error && !planting.data) {
    return (
      <Screen>
        <LoadFailed message={planting.error.message} onRetry={planting.reload} />
      </Screen>
    );
  }

  if (!planting.data) {
    return (
      <Screen>
        <LoadingNote label="Loading planting…" />
      </Screen>
    );
  }

  const shown = planting.data;
  const canEdit = shown.capabilities.includes("edit_planting");
  const canAddPhotos = shown.capabilities.includes("upload_photo");
  const canAddObservations = shown.capabilities.includes("add_observation");
  const canAddHarvests = shown.capabilities.includes("add_harvest");
  const canMarkStages = shown.capabilities.includes("add_milestone");
  const userId = session?.user.id;
  // The same rule for every photo here, the planting's own and its observations' and harvests':
  // edit_planting, or having added it. The API refuses everyone else anyway.
  const canDeletePhoto = (photo: { uploadedByUserId: string }) =>
    canEdit || (userId !== undefined && photo.uploadedByUserId === userId);

  // Back to the bed, which says the planting is gone. A planting opened without its bed underneath
  // (a link) opens the bed instead.
  async function remove() {
    if (await deleting.run(() => deletePlanting(plantingId))) {
      leaveFlash(bedFlashKey(shown.gardenBedId), "Planting deleted.");
      if (router.canGoBack()) router.back();
      else router.replace(`/garden-beds/${shown.gardenBedId}`);
    }
  }

  return (
    <Screen refresh={confirmingDelete ? undefined : [planting]}>
      {/* A refresh that failed. What's shown is from before it. */}
      {planting.error ? (
        <LoadFailed message={planting.error.message} onRetry={planting.reload} />
      ) : null}
      {flash.message ? <SuccessNote message={flash.message} /> : null}

      <Card>
        <Text accessibilityRole="header" style={styles.title}>
          {plantingTitle(shown)}
        </Text>
        <FactList>
          <Fact label="Planted" value={formatPlantedOn(shown.plantedAt)} />
          <Fact label="Crop type" value={cropCategoryLabel(shown.cropCategory)} />
          <Fact label="Started from" value={plantingMethodLabel(shown.plantingMethod)} />
          <Fact label="Quantity" value={quantityLabel(shown)} />
          <Fact label="Spot" value={cellName(shown.gridRow, shown.gridColumn)} />
          <Fact label="Status" value={shown.status === "completed" ? "Finished" : "Growing"} />
        </FactList>
        {shown.notes ? <Text style={styles.notes}>{shown.notes}</Text> : null}
      </Card>

      {canEdit && !confirmingDelete ? (
        <View style={styles.actions}>
          {shown.status === "completed" ? (
            <Button
              label="Reopen planting"
              variant="secondary"
              loading={finishing.busy}
              onPress={() =>
                finishing.run(async () => {
                  await updatePlanting(plantingId, { status: "active" });
                  planting.reload();
                })
              }
            />
          ) : (
            <Button
              label="Mark as finished"
              variant="secondary"
              loading={finishing.busy}
              onPress={() =>
                finishing.run(async () => {
                  await updatePlanting(plantingId, { status: "completed" });
                  planting.reload();
                })
              }
            />
          )}
          {finishing.error ? <ErrorNote message={finishing.error} /> : null}
          <Button
            label="Edit planting"
            variant="secondary"
            onPress={() => router.push(`/plantings/${plantingId}/edit`)}
          />
          <Button
            label="Delete planting"
            variant="destructive"
            onPress={() => {
              deleting.clearError();
              setConfirmingDelete(true);
            }}
          />
        </View>
      ) : null}

      {confirmingDelete ? (
        <Card>
          <ConfirmPanel
            question={`Delete ${plantingTitle(shown)}? This also deletes its harvests, observations, and photos, and it can't be undone.`}
            confirmLabel="Yes, delete"
            confirmAccessibilityLabel={`Yes, delete ${shown.cropName}`}
            cancelAccessibilityLabel={`Cancel deleting ${shown.cropName}`}
            busy={deleting.busy}
            onConfirm={remove}
            onCancel={() => setConfirmingDelete(false)}
          />
          {deleting.error ? <ErrorNote message={deleting.error} /> : null}
        </Card>
      ) : null}

      <SectionHeader title="Growth stages" />
      {/* Its stages follow the planting's date, type, and status, and its harvests, so they reload
          when those change. */}
      <GrowthStages
        key={`${shown.plantedAt}-${shown.cropCategory}-${shown.plantingMethod}-${shown.status}-${harvestsVersion}`}
        plantingId={plantingId}
        canMark={canMarkStages}
      />

      <SectionHeader
        title="Harvests"
        action={
          canAddHarvests
            ? {
                label: "Record harvest",
                accessibilityLabel: "Record harvest",
                onPress: () => router.push(`/plantings/${plantingId}/harvests/new`),
              }
            : undefined
        }
      />
      <PlantingHarvests
        plantingId={plantingId}
        canChange={(harvest) => canChangeHarvest(harvest, shown.capabilities, userId)}
        onEdit={(harvest) => router.push(`/harvests/${harvest.id}/edit`)}
        onDeleted={() => setHarvestsVersion((version) => version + 1)}
        canDeletePhoto={canDeletePhoto}
      />

      <SectionHeader
        title="Observations"
        action={
          canAddObservations
            ? {
                label: "Add observation",
                accessibilityLabel: "Add observation",
                onPress: () => router.push(`/plantings/${plantingId}/observations/new`),
              }
            : undefined
        }
      />
      <PlantingObservations
        plantingId={plantingId}
        canDeletePhoto={canDeletePhoto}
        canChange={(observation) => canChangeObservation(observation, shown.capabilities, userId)}
        onEdit={(observation) => router.push(`/observations/${observation.id}/edit`)}
      />

      <SectionHeader title="Photos" />
      <PlantingPhotos plantingId={plantingId} canAdd={canAddPhotos} canDelete={canDeletePhoto} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: Palette.forest, fontSize: 22, fontWeight: "500" },
  notes: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  actions: { gap: 8 },
});
