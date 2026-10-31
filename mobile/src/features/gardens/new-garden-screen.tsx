import { useRouter } from "expo-router";

import { Card } from "@/components/ui/card";
import { Screen } from "@/components/ui/screen";

import { createGarden } from "./api";
import type { NameAndDescription } from "./garden-form";
import { NameDescriptionForm } from "./name-description-form";

// Creates a personal garden and opens it. Organization gardens aren't offered here yet, because
// there is no list of the person's organizations to choose from.
export function NewGardenScreen() {
  const router = useRouter();

  async function create(values: NameAndDescription) {
    const created = await createGarden(values);
    router.replace(`/gardens/${created.id}`);
  }

  return (
    <Screen>
      <Card>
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
