import { Stack, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Card } from "@/components/ui/card";
import { DeleteSection } from "@/components/ui/delete-section";
import { ExpandableText } from "@/components/ui/expandable-text";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { OptionsButton, OptionsMenu, type MenuOption } from "@/components/ui/options-menu";
import { Screen } from "@/components/ui/screen";
import { SuccessNote } from "@/components/ui/success-note";
import { Palette } from "@/constants/palette";
import { BedPlantings } from "@/features/plantings/bed-plantings";
import { bedFlashKey, useFlash } from "@/hooks/use-flash";
import { useResource } from "@/hooks/use-resource";

import { isNotFound, isViewOnly, NotFoundScreen, ViewOnlyNote } from "./access-notes";
import { deleteGardenBed, getGardenBed, updateGardenBed } from "./api";
import { spacesPlanted } from "./bed-mini-grid";
import { bedChangesFrom } from "./garden-form";
import { NameDescriptionForm, type FormValues } from "./name-description-form";
import type { GardenBedDetail } from "./types";

// arranging: plantings can be moved and deleted. editing: the bed's details form is open.
type Mode = "viewing" | "arranging" | "editing";

// One bed: its name, how full it is, and its plantings. The gear in the top bar holds Arrange
// plantings (edit_planting), Edit bed, where it can also be deleted (edit_bed), and its QR code,
// which anyone who can see the bed may print. The API refuses what the person can't do anyway.
export function GardenBedScreen({ gardenBedId }: { gardenBedId: string }) {
  const router = useRouter();
  const loadBed = useCallback(() => getGardenBed(gardenBedId), [gardenBedId]);
  const loaded = useResource(loadBed);
  const [mode, setMode] = useState<Mode>("viewing");
  const [menuOpen, setMenuOpen] = useState(false);
  // How many spaces unfinished plantings hold, once the plantings have loaded.
  const [plantedCount, setPlantedCount] = useState<number>();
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
    await deleteGardenBed(id);
    if (router.canGoBack()) router.back();
    else router.replace(`/gardens/${gardenId}`);
  }

  // Leaves viewing for arranging or the details form, clearing the last message.
  function start(next: Mode) {
    setMenuOpen(false);
    setSavedMessage(undefined);
    flash.clear();
    setMode(next);
  }

  const options: MenuOption[] = [];
  if (canMovePlantings)
    options.push({ label: "Arrange plantings", onPress: () => start("arranging") });
  if (canEdit) options.push({ label: "Edit bed", onPress: () => start("editing") });
  // Anyone who can see the bed can print its label. Scanning it doesn't get around permissions.
  options.push({
    label: "QR code",
    onPress: () => {
      setMenuOpen(false);
      router.push(`/garden-beds/${id}/qr`);
    },
  });

  return (
    <Screen refresh={mode === "viewing" ? [pullable] : undefined}>
      <Stack.Screen
        options={{
          headerRight:
            mode === "viewing"
              ? () => <OptionsButton label="Bed options" onPress={() => setMenuOpen(true)} />
              : undefined,
        }}
      />
      <OptionsMenu
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        title={bed.name}
        options={options}
      />

      {savedMessage ? <SuccessNote message={savedMessage} /> : null}
      {flash.message ? <SuccessNote message={flash.message} /> : null}

      {mode === "editing" ? (
        <>
          <Card>
            <NameDescriptionForm
              noun="bed"
              initialName={bed.name}
              initialDescription={bed.description ?? ""}
              gridSize={{ rows: bed.gridRows, columns: bed.gridColumns }}
              submitLabel="Save changes"
              onSubmit={save}
              onCancel={() => setMode("viewing")}
            />
          </Card>
          {canEdit ? (
            <DeleteSection
              label="Delete bed"
              question={`Delete ${bed.name}? This also deletes everything recorded in it, and it can't be undone.`}
              onDelete={remove}
            />
          ) : null}
        </>
      ) : (
        <View style={styles.header}>
          <View style={styles.titleBlock}>
            <Text accessibilityRole="header" style={styles.title}>
              {bed.name}
            </Text>
            {plantedCount !== undefined ? (
              <Text style={styles.fullness}>
                {spacesPlanted(plantedCount, bed.gridRows, bed.gridColumns)}
              </Text>
            ) : null}
          </View>
          {bed.description ? (
            <ExpandableText text={bed.description} style={styles.description} />
          ) : null}
          {isViewOnly(bed.capabilities) ? <ViewOnlyNote /> : null}
        </View>
      )}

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
          onPlantedCount={setPlantedCount}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 12, paddingTop: 4 },
  titleBlock: { gap: 2 },
  title: { color: Palette.forest, fontSize: 24, fontWeight: "600" },
  fullness: { color: Palette.secondaryText, fontSize: 14 },
  description: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
