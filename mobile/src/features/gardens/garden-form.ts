export type Noun = "garden" | "bed";

// What a form hands on: the trimmed name, and the description unless it was left empty.
export type NameAndDescription = { name: string; description: string | undefined };

type FieldErrors = { name?: string; description?: string };

type Fields = { name: string; description: string };

type Validated = { values: NameAndDescription } | { errors: FieldErrors };

// The same rules the API applies (see docs/api.md), written as words that say how to fix each one.
// Lengths are counted after trimming, as the API does. An empty description means none.
export function validateNameAndDescription(input: Fields, noun: Noun): Validated {
  const name = input.name.trim();
  const description = input.description.trim();
  const errors: FieldErrors = {};

  if (name === "") errors.name = `Enter a name for the ${noun}.`;
  else if (name.length > 100) errors.name = "Use 100 characters or fewer for the name.";
  if (description.length > 500) {
    errors.description = "Use 500 characters or fewer for the description.";
  }

  if (errors.name || errors.description) return { errors };
  return { values: { name, description: description === "" ? undefined : description } };
}

// What to send to change a bed into what the form now holds: only the fields that differ. A
// description that was emptied becomes null, which clears it. Empty means nothing changed.
export function changesFrom(
  current: { name: string; description: string | null },
  next: NameAndDescription,
) {
  const changes: { name?: string; description?: string | null } = {};
  if (next.name !== current.name) changes.name = next.name;
  if (next.description !== (current.description ?? undefined)) {
    changes.description = next.description ?? null;
  }
  return changes;
}

// Whose a garden is: an organization's, or the person's own.
export function ownerLabel(garden: { organizationId: string | null }) {
  return garden.organizationId ? "Organization" : "Personal";
}
