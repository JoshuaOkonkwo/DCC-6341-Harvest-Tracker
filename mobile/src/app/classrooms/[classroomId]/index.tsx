import { Stack, useLocalSearchParams } from "expo-router";

import { ClassroomScreen } from "@/features/classrooms/classroom-screen";

export default function ClassroomRoute() {
  const { classroomId } = useLocalSearchParams<{ classroomId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Class" }} />
      <ClassroomScreen classroomId={classroomId} />
    </>
  );
}
