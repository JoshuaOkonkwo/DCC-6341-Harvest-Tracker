import { Stack, useLocalSearchParams } from "expo-router";

import { ClassroomDetailsScreen } from "@/features/classrooms/classroom-details-screen";

export default function ClassroomDetailsRoute() {
  const { classroomId } = useLocalSearchParams<{ classroomId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Class" }} />
      <ClassroomDetailsScreen classroomId={classroomId} />
    </>
  );
}
