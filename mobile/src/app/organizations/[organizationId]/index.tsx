import { Stack, useLocalSearchParams } from "expo-router";

import { OrganizationScreen } from "@/features/organizations/organization-screen";

export default function OrganizationRoute() {
  const { organizationId } = useLocalSearchParams<{ organizationId: string }>();

  return (
    <>
      {/* The page draws its own header over its banner. */}
      <Stack.Screen options={{ headerShown: false }} />
      <OrganizationScreen organizationId={organizationId} />
    </>
  );
}
