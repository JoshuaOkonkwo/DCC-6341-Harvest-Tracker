import { useRouter } from "expo-router";
import { StyleSheet, Text } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Screen } from "@/components/ui/screen";
import { Palette } from "@/constants/palette";

import { createGardenBed } from "./api";
import type { NameAndDescription } from "./garden-form";
import { NameDescriptionForm } from "./name-description-form";

// Adds a bed to a garden and opens it. Every bed sits in a cell of the garden's grid, so this is
// opened from an empty cell, which gives it that cell's row and column. Opened without them (a
// link, say), it has nowhere to put the bed, so it sends the person to the garden to pick a cell.
export function NewGardenBedScreen({
  gardenId,
  row,
  column,
}: {
  gardenId: string;
  row?: number;
  column?: number;
}) {
  const router = useRouter();

  if (row === undefined || column === undefined) {
    return (
      <Screen>
        <Card>
          <Text style={styles.note}>
            Choose an empty square on the garden&apos;s grid to add a bed there.
          </Text>
          <Button
            label="Go to the garden"
            variant="secondary"
            onPress={() => router.replace(`/gardens/${gardenId}`)}
          />
        </Card>
      </Screen>
    );
  }

  async function create(values: NameAndDescription) {
    const created = await createGardenBed(gardenId, {
      ...values,
      gridRow: row!,
      gridColumn: column!,
    });
    router.replace(`/garden-beds/${created.id}`);
  }

  return (
    <Screen>
      <Card>
        <Text style={styles.note}>{`This bed will go in row ${row}, column ${column}.`}</Text>
        <NameDescriptionForm
          noun="bed"
          submitLabel="Add bed"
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
