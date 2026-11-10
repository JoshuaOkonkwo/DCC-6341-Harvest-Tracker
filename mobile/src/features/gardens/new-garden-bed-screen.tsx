import { useRouter } from "expo-router";

import { Card } from "@/components/ui/card";
import { Screen } from "@/components/ui/screen";

import { createGardenBed } from "./api";
import { NameDescriptionForm, type FormValues } from "./name-description-form";

// What a new bed's grid starts as, until the person changes it.
const DEFAULT_GRID = { rows: 5, columns: 5 };

// Adds a bed to a garden and opens it. Its plantings will sit on a grid of the size chosen here.
export function NewGardenBedScreen({ gardenId }: { gardenId: string }) {
  const router = useRouter();

  // The form always hands on a size, since it was given one to start from.
  async function create({
    gridRows = DEFAULT_GRID.rows,
    gridColumns = DEFAULT_GRID.columns,
    ...rest
  }: FormValues) {
    const created = await createGardenBed(gardenId, {
      name: rest.name,
      description: rest.description,
      gridRows,
      gridColumns,
    });
    router.replace(`/garden-beds/${created.id}`);
  }

  return (
    <Screen>
      <Card>
        <NameDescriptionForm
          noun="bed"
          gridSize={DEFAULT_GRID}
          submitLabel="Add bed"
          onSubmit={create}
          onCancel={() => router.back()}
        />
      </Card>
    </Screen>
  );
}
