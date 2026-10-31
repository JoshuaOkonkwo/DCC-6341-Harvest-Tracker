import { Stack, useLocalSearchParams } from "expo-router";

import { InvitesScreen } from "@/features/organizations/invites-screen";

export default function InvitesRoute() {
  const { organizationId } = useLocalSearchParams<{ organizationId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Invites" }} />
      <InvitesScreen organizationId={organizationId} />
    </>
  );
}
