import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { Palette } from "@/constants/palette";
import { useAction } from "@/hooks/use-action";
import { useResource } from "@/hooks/use-resource";
import { listClassroomGardens } from "@/features/classrooms/api";

import { getActivity, startSubmission } from "./api";
import { dueLabel, linkLabel } from "./activity-form";
import { BedChoices, Choices, PlantingChoices } from "./link-field";
import type { Activity } from "./types";

type Choice = { gardenId?: string; gardenBedId?: string; plantingId?: string };

// Where a student starts their work on an activity: they choose which planting it's about, from
// what the activity points at (the planting itself, a bed's plantings, a garden's beds, or with no
// link, the class's gardens), then go to their draft. A new version can start on the planting of
// the last one.
export function StartWorkScreen({
  activityId,
  plantingId,
}: {
  activityId: string;
  plantingId?: string;
}) {
  const router = useRouter();
  const load = useCallback(() => getActivity(activityId), [activityId]);
  const activity = useResource(load);
  const starting = useAction();
  const [chosen, setChosen] = useState<Choice>({});

  if (activity.error && !activity.data) {
    return (
      <Screen>
        <LoadFailed message={activity.error.message} onRetry={activity.reload} />
      </Screen>
    );
  }
  if (!activity.data) {
    return (
      <Screen>
        <LoadingNote label="Loading activity…" />
      </Screen>
    );
  }

  const a = activity.data;
  const link = a.link;
  // A planting link fixes the choice; otherwise the last version's planting is offered first.
  const fixed = link?.kind === "planting" ? (link.plantingId ?? undefined) : undefined;
  const target = fixed ?? chosen.plantingId ?? (chosen.gardenId ? undefined : plantingId);

  async function start() {
    if (!target) return;
    let createdId: string | undefined;
    const worked = await starting.run(async () => {
      createdId = (await startSubmission(activityId, target)).id;
    });
    if (worked && createdId) router.replace(`/submissions/${createdId}`);
  }

  return (
    <Screen>
      <Card>
        <Text accessibilityRole="header" style={styles.title}>
          {a.title}
        </Text>
        <Text style={styles.due}>{dueLabel(a.dueAt)}</Text>
      </Card>

      <SectionHeader title="Which planting is your work about?" />
      {link && !link.canView ? (
        <Card>
          <Text style={styles.body}>{linkLabel(link)}</Text>
          <Text style={styles.muted}>
            You can&apos;t open this garden yet. Ask a Manager for access.
          </Text>
        </Card>
      ) : (
        <Card>
          <PlantingPicker activity={a} value={chosen} onChange={setChosen} />
          {plantingId && !fixed && !chosen.gardenId ? (
            <Text style={styles.muted}>Starting on the same planting as your last version.</Text>
          ) : null}
        </Card>
      )}

      {starting.error ? <ErrorNote message={starting.error} /> : null}
      <Button
        label="Start my work"
        disabled={!target || starting.busy || (link !== null && !link.canView)}
        loading={starting.busy}
        onPress={start}
      />
    </Screen>
  );
}

// The narrowing choices for what the activity points at.
function PlantingPicker({
  activity,
  value,
  onChange,
}: {
  activity: Activity;
  value: Choice;
  onChange: (choice: Choice) => void;
}) {
  const link = activity.link;
  if (link?.kind === "planting") {
    return <Text style={styles.body}>{linkLabel(link)}</Text>;
  }
  if (link?.kind === "bed" && link.gardenBedId) {
    const bedId = link.gardenBedId;
    return (
      <View style={styles.picker}>
        <Text style={styles.muted}>{linkLabel(link)}</Text>
        <PlantingChoices
          gardenBedId={bedId}
          value={value.plantingId}
          wholeLabel={null}
          onChange={(plantingId) => onChange({ gardenBedId: bedId, plantingId })}
        />
      </View>
    );
  }
  if (link?.kind === "garden") {
    return (
      <View style={styles.picker}>
        <Text style={styles.muted}>{linkLabel(link)}</Text>
        <BedAndPlanting gardenId={link.gardenId} value={value} onChange={onChange} />
      </View>
    );
  }
  return <ClassGardens classroomId={activity.classroomId} value={value} onChange={onChange} />;
}

function BedAndPlanting({
  gardenId,
  value,
  onChange,
}: {
  gardenId: string;
  value: Choice;
  onChange: (choice: Choice) => void;
}) {
  return (
    <>
      <BedChoices
        gardenId={gardenId}
        value={value.gardenBedId}
        wholeLabel={null}
        onChange={(gardenBedId) => onChange({ gardenId, gardenBedId })}
      />
      {value.gardenBedId ? (
        <PlantingChoices
          gardenBedId={value.gardenBedId}
          value={value.plantingId}
          wholeLabel={null}
          onChange={(plantingId) =>
            onChange({ gardenId, gardenBedId: value.gardenBedId, plantingId })
          }
        />
      ) : null}
    </>
  );
}

// For an activity about nothing in particular: any planting in the class's gardens.
function ClassGardens({
  classroomId,
  value,
  onChange,
}: {
  classroomId: string;
  value: Choice;
  onChange: (choice: Choice) => void;
}) {
  const load = useCallback(() => listClassroomGardens(classroomId), [classroomId]);
  const gardens = useResource(load);
  if (gardens.error && !gardens.data) {
    return <LoadFailed message={gardens.error.message} onRetry={gardens.reload} />;
  }
  if (!gardens.data) return <LoadingNote label="Loading gardens…" />;
  if (gardens.data.items.length === 0) {
    return <Text style={styles.muted}>This class has no gardens yet.</Text>;
  }
  return (
    <View style={styles.picker}>
      <Choices
        label="Garden"
        options={gardens.data.items.map((garden) => ({ id: garden.id, label: garden.name }))}
        value={value.gardenId}
        onChange={(gardenId) => onChange(gardenId ? { gardenId } : {})}
      />
      {value.gardenId ? (
        <BedAndPlanting gardenId={value.gardenId} value={value} onChange={onChange} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { color: Palette.forest, fontSize: 20, fontWeight: "700" },
  due: { color: Palette.forest, fontSize: 14, fontWeight: "600" },
  body: { color: Palette.forest, fontSize: 14, lineHeight: 21 },
  muted: { color: Palette.secondaryText, fontSize: 13, lineHeight: 19 },
  picker: { gap: 10 },
});
