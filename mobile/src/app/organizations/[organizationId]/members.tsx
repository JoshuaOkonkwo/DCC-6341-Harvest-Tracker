import { Stack, useLocalSearchParams } from "expo-router";

import { MembersScreen } from "@/features/organizations/members-screen";

export default function MembersRoute() {
  const { organizationId } = useLocalSearchParams<{ organizationId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Members" }} />
      <MembersScreen organizationId={organizationId} />
    </>
  );
}
