import { Stack, useLocalSearchParams } from "expo-router";

import { NewClassroomScreen } from "@/features/classrooms/new-classroom-screen";

export default function NewClassroomRoute() {
  const { organizationId } = useLocalSearchParams<{ organizationId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "New class" }} />
      <NewClassroomScreen organizationId={organizationId} />
    </>
  );
}
