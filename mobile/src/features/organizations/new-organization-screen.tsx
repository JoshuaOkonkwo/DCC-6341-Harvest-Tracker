import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Screen } from "@/components/ui/screen";
import { SuccessDialog } from "@/components/ui/success-dialog";
import { Palette } from "@/constants/palette";

import { createOrganization } from "./api";
import { OrganizationForm } from "./organization-form-view";
import type { OrganizationValues } from "./organization-form";

// Creates an organization. The person becomes its manager, which a dialog confirms before opening
// the new organization.
export function NewOrganizationScreen() {
  const router = useRouter();
  const [createdId, setCreatedId] = useState<string>();

  async function create(values: OrganizationValues) {
    const created = await createOrganization(values);
    setCreatedId(created.id);
  }

  return (
    <Screen>
      <View style={styles.intro}>
        <Text accessibilityRole="header" style={styles.title}>
          Set up your organization
        </Text>
        <Text style={styles.lead}>
          Members share the gardens it owns. You can change these settings later.
        </Text>
      </View>

      <OrganizationForm
        submitLabel="Create organization"
        onSubmit={create}
        onCancel={() => router.back()}
      />

      <SuccessDialog
        visible={createdId !== undefined}
        title="Organization created"
        outcome="You are the manager of this organization."
        detail="Invite people from the organization's page whenever you're ready."
        actionLabel="Continue"
        onAction={() => {
          if (createdId) router.replace(`/organizations/${createdId}`);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { gap: 4, paddingVertical: 4 },
  title: { color: Palette.forest, fontSize: 18, fontWeight: "700" },
  lead: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
