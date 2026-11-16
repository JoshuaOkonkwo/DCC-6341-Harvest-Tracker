import { Stack, useLocalSearchParams } from "expo-router";

import { ClassroomSettingsScreen } from "@/features/classrooms/classroom-settings-screen";

export default function ClassroomSettingsRoute() {
  const { classroomId } = useLocalSearchParams<{ classroomId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Class settings" }} />
      <ClassroomSettingsScreen classroomId={classroomId} />
    </>
  );
}
