import { Stack, useLocalSearchParams } from "expo-router";

import { OrganizationSettingsScreen } from "@/features/organizations/organization-settings-screen";

export default function OrganizationSettingsRoute() {
  const { organizationId } = useLocalSearchParams<{ organizationId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Settings" }} />
      <OrganizationSettingsScreen organizationId={organizationId} />
    </>
  );
}
