import { Stack, useLocalSearchParams } from "expo-router";

import { AddMembersScreen } from "@/features/classrooms/add-members-screen";

export default function AddStudentsRoute() {
  const { classroomId } = useLocalSearchParams<{ classroomId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Add students" }} />
      <AddMembersScreen classroomId={classroomId} role="student" />
    </>
  );
}
