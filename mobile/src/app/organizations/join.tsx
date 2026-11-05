import { Stack } from "expo-router";

import { JoinOrganizationScreen } from "@/features/organizations/join-organization-screen";

export default function JoinOrganizationRoute() {
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Join organization" }} />
      <JoinOrganizationScreen />
    </>
  );
}
