import { useRouter } from "expo-router";
import { StyleSheet, Text } from "react-native";

import { Card } from "@/components/ui/card";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";

import { createClassroom, type NewClassroom } from "./api";
import { ClassroomForm } from "./classroom-form-view";

// Creates a class in an educational organization and opens it. Only Managers can; the API refuses
// everyone else.
export function NewClassroomScreen({ organizationId }: { organizationId: string }) {
  const router = useRouter();

  async function create(values: NewClassroom) {
    const created = await createClassroom(organizationId, values);
    router.replace(`/classrooms/${created.id}`);
  }

  return (
    <Screen>
      <Card>
        <Text style={styles.note}>
          {
            "You'll be the class's first educator. Next, add its students and the gardens it works in."
          }
        </Text>
        <ClassroomForm
          submitLabel="Create class"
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
