import { Stack, useLocalSearchParams } from "expo-router";

import { ClassroomInvitesScreen } from "@/features/classrooms/classroom-invites-screen";

export default function ClassroomInvitesRoute() {
  const { classroomId } = useLocalSearchParams<{ classroomId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Invite students" }} />
      <ClassroomInvitesScreen classroomId={classroomId} />
    </>
  );
}
