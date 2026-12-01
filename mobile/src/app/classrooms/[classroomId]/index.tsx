import { Stack, useLocalSearchParams } from "expo-router";

import { ClassroomScreen } from "@/features/classrooms/classroom-screen";

export default function ClassroomRoute() {
  const { classroomId } = useLocalSearchParams<{ classroomId: string }>();

  return (
    <>
      {/* The page draws its own header over its banner. */}
      <Stack.Screen options={{ headerShown: false }} />
      <ClassroomScreen classroomId={classroomId} />
    </>
  );
}
