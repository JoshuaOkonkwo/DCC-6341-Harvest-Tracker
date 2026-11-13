import { Stack, useLocalSearchParams } from "expo-router";

import { ClassroomGardensScreen } from "@/features/classrooms/classroom-gardens-screen";

export default function ClassroomGardensRoute() {
  const { classroomId } = useLocalSearchParams<{ classroomId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Class gardens" }} />
      <ClassroomGardensScreen classroomId={classroomId} />
    </>
  );
}
