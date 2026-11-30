export type Noun = "garden" | "bed";

// The API's limits (see docs/api.md).
export const MAX_NAME_LENGTH = 100;
export const MAX_DESCRIPTION_LENGTH = 500;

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
  else if (name.length > MAX_NAME_LENGTH) {
    errors.name = `Use ${MAX_NAME_LENGTH} characters or fewer for the name.`;
  }
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    errors.description = `Use ${MAX_DESCRIPTION_LENGTH} characters or fewer for the description.`;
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

// The largest grid a bed can have, in rows and in columns (see docs/api.md).
export const MAX_GRID_SIZE = 13;

export type GridSize = { gridRows: number; gridColumns: number };

type GridSizeErrors = { rows?: string; columns?: string };

// Reads what was typed for the size of a bed's grid. Only plain digits count, so "2.5", "1e1"
// and "+3" are asked for again rather than guessed at.
export function validateGridSize(input: {
  rows: string;
  columns: string;
}): { values: GridSize } | { errors: GridSizeErrors } {
  const rows = readSize(input.rows);
  const columns = readSize(input.columns);
  const errors: GridSizeErrors = {};
  if (rows === undefined) errors.rows = `Enter a number of rows from 1 to ${MAX_GRID_SIZE}.`;
  if (columns === undefined) {
    errors.columns = `Enter a number of columns from 1 to ${MAX_GRID_SIZE}.`;
  }
  if (rows === undefined || columns === undefined) return { errors };
  return { values: { gridRows: rows, gridColumns: columns } };
}

function readSize(typed: string) {
  const text = typed.trim();
  if (!/^\d+$/.test(text)) return undefined;
  const size = Number(text);
  return size >= 1 && size <= MAX_GRID_SIZE ? size : undefined;
}

// What to send to change a garden into what the form now holds: only the fields that differ, as
// with changesFrom. Empty means nothing changed.
// The colour is compared with the one the garden shows, so leaving an automatic colour as it is
// sends nothing.
export function gardenChangesFrom(
  current: { name: string; description: string | null; isPublic: boolean; shownColor?: string },
  next: NameAndDescription & { isPublic: boolean; color?: string },
) {
  const changes: {
    name?: string;
    description?: string | null;
    isPublic?: boolean;
    color?: string;
  } = changesFrom(current, next);
  if (next.isPublic !== current.isPublic) changes.isPublic = next.isPublic;
  if (next.color !== undefined && next.color !== current.shownColor) changes.color = next.color;
  return changes;
}

// What to send to change a bed into what the form now holds, including the size of its grid.
export function bedChangesFrom(
  current: { name: string; description: string | null } & GridSize,
  next: NameAndDescription & GridSize,
) {
  const changes: { name?: string; description?: string | null } & Partial<GridSize> = changesFrom(
    current,
    next,
  );
  if (next.gridRows !== current.gridRows) changes.gridRows = next.gridRows;
  if (next.gridColumns !== current.gridColumns) changes.gridColumns = next.gridColumns;
  return changes;
}

// Whose a garden is: an organization's, or the person's own.
export function ownerLabel(garden: { organizationId: string | null }) {
  return garden.organizationId ? "Organization" : "Personal";
}
