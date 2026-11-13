import { Stack, useLocalSearchParams } from "expo-router";

import { AddMembersScreen } from "@/features/classrooms/add-members-screen";

export default function AddEducatorsRoute() {
  const { classroomId } = useLocalSearchParams<{ classroomId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Add educators" }} />
      <AddMembersScreen classroomId={classroomId} role="educator" />
    </>
  );
}
