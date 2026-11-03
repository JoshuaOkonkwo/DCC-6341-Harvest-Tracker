import { useRouter } from "expo-router";
import { StyleSheet, Text } from "react-native";

import { Card } from "@/components/ui/card";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";

import { createGarden } from "./api";
import type { NameAndDescription } from "./garden-form";
import { NameDescriptionForm } from "./name-description-form";

// Creates a garden and opens it. Opened from an organization's page, it creates one for that
// organization, which the API only allows for roles with manage_members. Opened from the Gardens
// tab, it creates a personal garden: choosing an organization there isn't offered yet.
export function NewGardenScreen({ organizationId }: { organizationId?: string }) {
  const router = useRouter();

  async function create(values: NameAndDescription) {
    const created = await createGarden({ ...values, organizationId });
    router.replace(`/gardens/${created.id}`);
  }

  return (
    <Screen>
      <Card>
        {organizationId ? (
          <Text style={styles.note}>
            This garden will belong to the organization. Members can see it, and what else they can
            do depends on their role.
          </Text>
        ) : null}
        <NameDescriptionForm
          noun="garden"
          submitLabel="Create garden"
          onSubmit={create}
          onCancel={() => router.back()}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  note: { color: Palette.secondaryText, fontSize: 13, lineHeight: 19 },
});
