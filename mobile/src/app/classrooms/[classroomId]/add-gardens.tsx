import { Stack, useLocalSearchParams } from "expo-router";

import { AddGardensScreen } from "@/features/classrooms/add-gardens-screen";

export default function AddClassroomGardensRoute() {
  const { classroomId } = useLocalSearchParams<{ classroomId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Add gardens" }} />
      <AddGardensScreen classroomId={classroomId} />
    </>
  );
}
