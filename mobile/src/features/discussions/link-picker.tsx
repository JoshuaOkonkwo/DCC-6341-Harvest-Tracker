import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Sheet } from "@/components/ui/sheet";
import { Palette } from "@/constants/palette";
import { listGardenBeds, listGardens } from "@/features/gardens/api";
import { listHarvests } from "@/features/harvests/api";
import { listObservations } from "@/features/observations/api";
import { listPlantings } from "@/features/plantings/api";
import { usePagedResource } from "@/hooks/use-paged-resource";
import type { Page } from "@/lib/api";

import type { ComposerLink } from "./composer-form";
import type { LinkTarget } from "./types";

type Garden = { id: string; name: string };
type Bed = { id: string; name: string };
type Planting = { id: string; cropName: string; variety: string | null };

// Where the picker is: choosing a garden, a bed in it, a planting in that, then the planting itself
// or one of its observations or harvests.
type Step =
  | { at: "gardens" }
  | { at: "beds"; garden: Garden }
  | { at: "plantings"; garden: Garden; bed: Bed }
  | { at: "records"; garden: Garden; bed: Bed; planting: Planting };

type LinkPickerProps = {
  organizationId: string;
  visible: boolean;
  onClose: () => void;
  // Whether this record can still be added (room left, and not linked already).
  canAdd: (target: LinkTarget) => boolean;
  onPick: (link: Omit<ComposerLink, "key">) => void;
};

function crop(planting: Planting) {
  return planting.variety ? `${planting.cropName} (${planting.variety})` : planting.cropName;
}

function shortDay(at: string) {
  return new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// Picks a planting, observation, or harvest to link from the organization's gardens the person can
// see, one level at a time, on a sheet over the composer.
export function LinkPicker({ organizationId, visible, onClose, canAdd, onPick }: LinkPickerProps) {
  const [step, setStep] = useState<Step>({ at: "gardens" });

  function close() {
    setStep({ at: "gardens" });
    onClose();
  }

  function pick(link: Omit<ComposerLink, "key">) {
    onPick(link);
    close();
  }

  const back =
    step.at === "beds"
      ? () => setStep({ at: "gardens" })
      : step.at === "plantings"
        ? () => setStep({ at: "beds", garden: step.garden })
        : step.at === "records"
          ? () => setStep({ at: "plantings", garden: step.garden, bed: step.bed })
          : undefined;

  const title =
    step.at === "gardens"
      ? "Link a record"
      : step.at === "beds"
        ? step.garden.name
        : step.at === "plantings"
          ? step.bed.name
          : crop(step.planting);

  return (
    <Sheet visible={visible} onClose={close} style={styles.sheet}>
      <View style={styles.top}>
        {back ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={8}
            onPress={back}
            style={styles.back}
          >
            <Ionicons name="chevron-back" size={22} color={Palette.deepGreen} />
          </Pressable>
        ) : null}
        <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>
          {title}
        </Text>
      </View>
      <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
        {step.at === "gardens" ? (
          <Choices
            load={(cursor) => listGardens({ cursor, organizationId })}
            key={organizationId}
            noun="gardens"
            empty="There aren't any gardens here that you can see."
            render={(garden: Garden) => (
              <Row
                key={garden.id}
                label={garden.name}
                onPress={() => setStep({ at: "beds", garden })}
              />
            )}
          />
        ) : step.at === "beds" ? (
          <Choices
            load={(cursor) => listGardenBeds(step.garden.id, { cursor })}
            key={step.garden.id}
            noun="beds"
            empty="This garden has no beds yet."
            render={(bed: Bed) => (
              <Row
                key={bed.id}
                label={bed.name}
                onPress={() => setStep({ at: "plantings", garden: step.garden, bed })}
              />
            )}
          />
        ) : step.at === "plantings" ? (
          <Choices
            load={(cursor) => listPlantings(step.bed.id, { cursor })}
            key={step.bed.id}
            noun="plantings"
            empty="This bed has no plantings yet."
            render={(planting: Planting) => (
              <Row
                key={planting.id}
                label={crop(planting)}
                onPress={() => setStep({ ...step, at: "records", planting })}
              />
            )}
          />
        ) : (
          <Records step={step} canAdd={canAdd} onPick={pick} />
        )}
      </ScrollView>
      <Button label="Cancel" variant="secondary" onPress={close} />
    </Sheet>
  );
}

// A planting's own row, then its observations and harvests, any of which can be linked.
function Records({
  step,
  canAdd,
  onPick,
}: {
  step: Extract<Step, { at: "records" }>;
  canAdd: (target: LinkTarget) => boolean;
  onPick: (link: Omit<ComposerLink, "key">) => void;
}) {
  const { garden, bed, planting } = step;
  const where = `${bed.name}, ${garden.name}`;
  const plantingTarget: LinkTarget = { kind: "planting", id: planting.id };

  return (
    <>
      <Row
        label={`The planting: ${crop(planting)}`}
        disabled={!canAdd(plantingTarget)}
        onPress={() => onPick({ target: plantingTarget, title: crop(planting), detail: where })}
      />
      <Text style={styles.group}>Observations</Text>
      <Choices
        load={(cursor) => listObservations(planting.id, { cursor })}
        key={`o-${planting.id}`}
        noun="observations"
        empty="No observations yet."
        render={(observation: { id: string; observedAt: string }) => {
          const target: LinkTarget = { kind: "observation", id: observation.id };
          return (
            <Row
              key={observation.id}
              label={`Observation, ${shortDay(observation.observedAt)}`}
              disabled={!canAdd(target)}
              onPress={() =>
                onPick({
                  target,
                  title: `Observation of ${crop(planting)}`,
                  detail: `${where}, ${shortDay(observation.observedAt)}`,
                })
              }
            />
          );
        }}
      />
      <Text style={styles.group}>Harvests</Text>
      <Choices
        load={(cursor) => listHarvests(planting.id, { cursor })}
        key={`h-${planting.id}`}
        noun="harvests"
        empty="No harvests yet."
        render={(harvest: {
          id: string;
          harvestedAt: string;
          yieldQuantity: string;
          yieldUnit: string;
        }) => {
          const target: LinkTarget = { kind: "harvest", id: harvest.id };
          const amount = `${harvest.yieldQuantity} ${harvest.yieldUnit}`;
          return (
            <Row
              key={harvest.id}
              label={`Harvest, ${amount}, ${shortDay(harvest.harvestedAt)}`}
              disabled={!canAdd(target)}
              onPress={() =>
                onPick({
                  target,
                  title: `Harvest of ${crop(planting)}, ${amount}`,
                  detail: `${where}, ${shortDay(harvest.harvestedAt)}`,
                })
              }
            />
          );
        }}
      />
    </>
  );
}

// One level's choices, a page at a time. Give it a key per level, so a new level loads afresh.
function Choices<T>({
  load,
  noun,
  empty,
  render,
}: {
  load: (cursor?: string) => Promise<Page<T>>;
  noun: string;
  empty: string;
  render: (item: T) => React.ReactNode;
}) {
  // The loader is rebuilt on every render. Each level's list is its own component (keyed by the
  // level), so the first loader it's given is the one it keeps.
  const [loadPage] = useState(() => load);
  const list = usePagedResource(loadPage);

  if (list.error && !list.items) {
    return <LoadFailed message={list.error.message} onRetry={list.reload} />;
  }
  if (!list.items) return <LoadingNote label={`Loading ${noun}…`} />;
  return (
    <View style={styles.choices}>
      {list.items.length === 0 ? <Text style={styles.empty}>{empty}</Text> : null}
      {list.items.map(render)}
      {list.moreError ? <ErrorNote message={list.moreError} /> : null}
      {list.hasMore ? (
        <Button
          label={`Show more ${noun}`}
          variant="secondary"
          loading={list.loadingMore}
          onPress={list.showMore}
        />
      ) : null}
    </View>
  );
}

function Row({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={disabled ? { disabled: true } : undefined}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <Text style={styles.rowLabel} numberOfLines={2}>
        {label}
      </Text>
      <Ionicons name="chevron-forward" size={16} color={Palette.subtleIcon} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sheet: { maxHeight: "85%" },
  top: { flexDirection: "row", alignItems: "center", gap: 6 },
  back: { width: 32, height: 44, justifyContent: "center" },
  title: { flex: 1, color: Palette.forest, fontSize: 18, fontWeight: "600" },
  list: { flexGrow: 0 },
  listContent: { gap: 8, paddingBottom: 4 },
  choices: { gap: 8 },
  group: { color: Palette.secondaryText, fontSize: 13, fontWeight: "600", marginTop: 8 },
  empty: { color: Palette.secondaryText, fontSize: 14 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.white,
  },
  pressed: { backgroundColor: Palette.paleGreen },
  disabled: { opacity: 0.45 },
  rowLabel: { flex: 1, color: Palette.forest, fontSize: 15 },
});
