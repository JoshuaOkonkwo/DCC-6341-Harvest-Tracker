import { Stack } from "expo-router";

import { NewOrganizationScreen } from "@/features/organizations/new-organization-screen";

export default function NewOrganizationRoute() {
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "New organization" }} />
      <NewOrganizationScreen />
    </>
  );
}
