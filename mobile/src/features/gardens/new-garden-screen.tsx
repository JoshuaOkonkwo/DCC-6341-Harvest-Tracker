import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text } from "react-native";

import { Card } from "@/components/ui/card";
import { Screen } from "@/components/ui/screen";
import { COLOR_KEYS } from "@/constants/card-colors";
import { Palette } from "@/constants/palette";

import { createGarden } from "./api";
import { NameDescriptionForm, type FormValues } from "./name-description-form";

// Creates a garden and opens it. Opened from an organization's page, it creates one for that
// organization, which the API only allows for roles with manage_members. Opened from the Gardens
// tab, it creates a personal garden: choosing an organization there isn't offered yet.
export function NewGardenScreen({ organizationId }: { organizationId?: string }) {
  const router = useRouter();
  // A new garden starts on a colour picked at random, so gardens look varied without anyone choosing.
  const [startColor] = useState(() => COLOR_KEYS[Math.floor(Math.random() * COLOR_KEYS.length)]!);

  async function create(values: FormValues) {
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
          initialPublic={false}
          initialColor={startColor}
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
