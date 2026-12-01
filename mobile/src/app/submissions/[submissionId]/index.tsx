import { Stack, useLocalSearchParams } from "expo-router";

import { SubmissionScreen } from "@/features/activities/submission-screen";

export default function SubmissionRoute() {
  const { submissionId } = useLocalSearchParams<{ submissionId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Work" }} />
      <SubmissionScreen submissionId={submissionId} />
    </>
  );
}
