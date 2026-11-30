import { Stack, useLocalSearchParams } from "expo-router";

import { OrganizationDetailsScreen } from "@/features/organizations/organization-details-screen";

export default function OrganizationDetailsRoute() {
  const { organizationId } = useLocalSearchParams<{ organizationId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "About this organization" }} />
      <OrganizationDetailsScreen organizationId={organizationId} />
    </>
  );
}
