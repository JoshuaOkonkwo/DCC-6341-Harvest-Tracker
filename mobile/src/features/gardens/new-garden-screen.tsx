import { useRouter } from "expo-router";
import { StyleSheet, Text } from "react-native";

import { Card } from "@/components/ui/card";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";

import { createGarden } from "./api";
import { NameDescriptionForm, type FormValues } from "./name-description-form";

// What a new garden's grid starts as, until the person changes it.
const DEFAULT_GRID = { rows: 5, columns: 5 };

// Creates a garden and opens it. Opened from an organization's page, it creates one for that
// organization, which the API only allows for roles with manage_members. Opened from the Gardens
// tab, it creates a personal garden: choosing an organization there isn't offered yet.
export function NewGardenScreen({ organizationId }: { organizationId?: string }) {
  const router = useRouter();

  // The form always hands on a size, since it was given one to start from.
  async function create({
    gridRows = DEFAULT_GRID.rows,
    gridColumns = DEFAULT_GRID.columns,
    ...rest
  }: FormValues) {
    const created = await createGarden({ ...rest, gridRows, gridColumns, organizationId });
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
          gridSize={DEFAULT_GRID}
          initialPublic={false}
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
