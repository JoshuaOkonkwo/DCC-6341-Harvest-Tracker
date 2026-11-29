import { useRouter } from "expo-router";
import { StyleSheet, Text } from "react-native";

import { Card } from "@/components/ui/card";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";
import { activityFlashKey, leaveFlash } from "@/hooks/use-flash";

import { createActivity } from "./api";
import type { ActivityValues, SaveIntent } from "./activity-form";
import { ActivityFormView } from "./activity-form-view";

// Creates an activity for every student of the class, as a draft or published straight away, and
// opens it. Only the class's educators and Managers can; the API refuses everyone else.
export function NewActivityScreen({ classroomId }: { classroomId: string }) {
  const router = useRouter();

  async function create(values: ActivityValues, intent: SaveIntent) {
    const publish = intent === "publish";
    const created = await createActivity(classroomId, {
      ...values,
      status: publish ? "published" : "draft",
    });
    leaveFlash(
      activityFlashKey(created.id),
      publish
        ? "Activity published. The class's students can see it now."
        : "Draft saved. Students won't see it until you publish it.",
    );
    router.replace(`/activities/${created.id}`);
  }

  return (
    <Screen>
      <Card>
        <Text style={styles.note}>
          Every student in the class gets this activity, including students who join later.
        </Text>
        <ActivityFormView
          classroomId={classroomId}
          buttons={[
            { intent: "publish", label: "Publish" },
            { intent: "save", label: "Save as draft", variant: "secondary" },
          ]}
          onSubmit={create}
          onCancel={() => router.back()}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  note: { color: Palette.secondaryText, fontSize: 13, lineHeight: 19 },
});
