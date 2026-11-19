import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { SuccessNote } from "@/components/ui/success-note";
import { Palette } from "@/constants/palette";
import { Pill } from "@/components/ui/pill";
import { BedPlantings } from "@/features/plantings/bed-plantings";
import { useAction } from "@/hooks/use-action";
import { bedFlashKey, useFlash } from "@/hooks/use-flash";
import { useResource } from "@/hooks/use-resource";

import { isNotFound, isViewOnly, NotFoundScreen, ViewOnlyNote } from "./access-notes";
import { deleteGardenBed, getGardenBed, updateGardenBed } from "./api";
import { bedChangesFrom } from "./garden-form";
import { NameDescriptionForm, type FormValues } from "./name-description-form";
import type { GardenBedDetail } from "./types";

// arranging: plantings can be moved and deleted. editing: the bed's details form is open.
type Mode = "viewing" | "arranging" | "editing" | "confirming-delete";

// One bed: its details, edited in place, and deletable, with a way to its QR code. Edit and Delete
// are left out when the person's capabilities don't include edit_bed. The API refuses them anyway.
export function GardenBedScreen({ gardenBedId }: { gardenBedId: string }) {
  const router = useRouter();
  const loadBed = useCallback(() => getGardenBed(gardenBedId), [gardenBedId]);
  const loaded = useResource(loadBed);
  const deleting = useAction();
  const [mode, setMode] = useState<Mode>("viewing");
  // The bed as the server returned it after a save, which is newer than what was first loaded.
  const [saved, setSaved] = useState<GardenBedDetail>();
  // "Changes saved." after the details, or "Plantings moved." after arranging.
  const [savedMessage, setSavedMessage] = useState<string>();
  // "Planting added." or "Planting deleted.", left by the planting screens on the way back here.
  const flash = useFlash(bedFlashKey(gardenBedId));
  const bed = saved ?? loaded.data;
  // Pulling down shows the bed as it is now, not as it was saved here.
  const pullable = {
    refresh: () => {
      setSaved(undefined);
      loaded.refresh();
    },
    refreshing: loaded.refreshing,
  };

  if (isNotFound(loaded.error)) return <NotFoundScreen message={loaded.error.message} />;

  if (loaded.error && !bed) {
    return (
      <Screen>
        <LoadFailed message={loaded.error.message} onRetry={loaded.reload} />
      </Screen>
    );
  }

  if (!bed) {
    return (
      <Screen>
        <LoadingNote label="Loading bed…" />
      </Screen>
    );
  }

  const { id, gardenId } = bed;
  const canEdit = bed.capabilities.includes("edit_bed");
  const canMovePlantings = bed.capabilities.includes("edit_planting");

  // Only what changed is sent. If nothing did, the form just closes: there is nothing to save.
  async function save(values: FormValues) {
    const changes = bedChangesFrom(bed!, {
      name: values.name,
      description: values.description,
      gridRows: values.gridRows ?? bed!.gridRows,
      gridColumns: values.gridColumns ?? bed!.gridColumns,
    });
    if (Object.keys(changes).length === 0) {
      setMode("viewing");
      return;
    }
    setSaved(await updateGardenBed(id, changes));
    setSavedMessage("Changes saved.");
    setMode("viewing");
  }

  // Goes back to the garden the bed was opened from, which refreshes itself. A bed opened without
  // one underneath (a link) opens its garden instead.
  async function remove() {
    if (await deleting.run(() => deleteGardenBed(id))) {
      if (router.canGoBack()) router.back();
      else router.replace(`/gardens/${gardenId}`);
    }
  }

  return (
    <Screen refresh={mode === "viewing" ? [pullable] : undefined}>
      {savedMessage ? <SuccessNote message={savedMessage} /> : null}
      {flash.message ? <SuccessNote message={flash.message} /> : null}

      {mode === "editing" ? (
        <Card>
          <NameDescriptionForm
            noun="bed"
            initialName={bed.name}
            initialDescription={bed.description ?? ""}
            gridSize={{ rows: bed.gridRows, columns: bed.gridColumns }}
            submitLabel="Save changes"
            onSubmit={save}
            onCancel={() => setMode(canMovePlantings ? "arranging" : "viewing")}
          />
        </Card>
      ) : (
        <Card>
          <Text style={styles.title}>{bed.name}</Text>
          {bed.description ? <Text style={styles.description}>{bed.description}</Text> : null}
          <View style={styles.pills}>
            <Pill label={`${bed.gridRows} × ${bed.gridColumns} grid`} />
          </View>
          {isViewOnly(bed.capabilities) ? <ViewOnlyNote /> : null}
        </Card>
      )}

      {/* Anyone who can see the bed can print its label. Scanning it doesn't get around permissions. */}
      {mode === "viewing" ? (
        <Button
          label="QR code"
          variant="secondary"
          onPress={() => router.push(`/garden-beds/${id}/qr`)}
        />
      ) : null}

      {mode === "viewing" && (canEdit || canMovePlantings) ? (
        <View style={styles.actions}>
          <Button
            label="Edit bed"
            variant="secondary"
            onPress={() => {
              setSavedMessage(undefined);
              flash.clear();
              // People who can move plantings arrange them first; others only have the details.
              setMode(canMovePlantings ? "arranging" : "editing");
            }}
          />
          {canEdit ? (
            <Button
              label="Delete bed"
              variant="destructive"
              onPress={() => {
                deleting.clearError();
                setMode("confirming-delete");
              }}
            />
          ) : null}
        </View>
      ) : null}

      {mode === "confirming-delete" ? (
        <Card>
          <ConfirmPanel
            question={`Delete ${bed.name}? This also deletes everything recorded in it, and it can't be undone.`}
            confirmLabel="Yes, delete"
            confirmAccessibilityLabel={`Yes, delete ${bed.name}`}
            cancelAccessibilityLabel={`Cancel deleting ${bed.name}`}
            busy={deleting.busy}
            onConfirm={remove}
            onCancel={() => setMode("viewing")}
          />
          {deleting.error ? <ErrorNote message={deleting.error} /> : null}
        </Card>
      ) : null}

      {mode === "viewing" || mode === "arranging" ? (
        <BedPlantings
          gardenBedId={id}
          rows={bed.gridRows}
          columns={bed.gridColumns}
          capabilities={bed.capabilities}
          editing={mode === "arranging"}
          onEditingDone={(message) => {
            setMode("viewing");
            setSavedMessage(message);
          }}
          onEditDetails={canEdit ? () => setMode("editing") : undefined}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: Palette.forest, fontSize: 22, fontWeight: "500" },
  description: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
  actions: { gap: 8 },
  pills: { flexDirection: "row", gap: 6 },
});
