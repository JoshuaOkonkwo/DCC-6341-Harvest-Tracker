import { useRouter } from "expo-router";

import { Card } from "@/components/ui/card";
import { Screen } from "@/components/ui/screen";

import { createGardenBed } from "./api";
import type { NameAndDescription } from "./garden-form";
import { NameDescriptionForm } from "./name-description-form";

// Adds a bed to a garden and opens it.
export function NewGardenBedScreen({ gardenId }: { gardenId: string }) {
  const router = useRouter();

  async function create(values: NameAndDescription) {
    const created = await createGardenBed(gardenId, values);
    router.replace(`/garden-beds/${created.id}`);
  }

  return (
    <Screen>
      <Card>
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
