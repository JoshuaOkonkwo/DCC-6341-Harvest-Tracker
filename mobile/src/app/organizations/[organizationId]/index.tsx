import { Stack, useLocalSearchParams } from "expo-router";

import { OrganizationScreen } from "@/features/organizations/organization-screen";

export default function OrganizationRoute() {
  const { organizationId } = useLocalSearchParams<{ organizationId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Organization" }} />
      <OrganizationScreen organizationId={organizationId} />
    </>
  );
}
