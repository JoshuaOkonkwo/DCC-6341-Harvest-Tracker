import { Stack, useLocalSearchParams } from "expo-router";

import { PeopleScreen } from "@/features/classrooms/people-screen";

export default function ClassroomPeopleRoute() {
  const { classroomId } = useLocalSearchParams<{ classroomId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "People" }} />
      <PeopleScreen classroomId={classroomId} />
    </>
  );
}
