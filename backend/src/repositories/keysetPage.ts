import { and, eq, gt, lt, or, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

import type { PageCursor } from "../lib/pagination.js";

export type { PageCursor };

// Select this next to the row's other columns, as `createdAtExact`, so toPage can build a cursor.
export function createdAtText(createdAt: PgColumn) {
  return sql<string>`${createdAt}::text`;
}

// The rows after the cursor, for a list ordered by (createdAt, id) in the given direction.
export function afterCursor(
  columns: { createdAt: PgColumn; id: PgColumn },
  after: PageCursor | undefined,
  direction: "asc" | "desc",
): SQL | undefined {
  if (!after) return undefined;
  const compare = direction === "asc" ? gt : lt;
  const position = sql`${after.createdAt}::timestamptz`;
  return or(
    compare(columns.createdAt, position),
    and(eq(columns.createdAt, position), compare(columns.id, after.id)),
  );
}

// Turns the rows of a query that asked for one more than `limit` into a page. The extra row is only
// there to show that another page exists, so it isn't returned.
export function toPage<T extends { createdAtExact: string }>(
  rows: T[],
  limit: number,
  idOf: (row: T) => string,
) {
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const next: PageCursor | null =
    rows.length > limit && last ? { createdAt: last.createdAtExact, id: idOf(last) } : null;
  return { items: page.map(({ createdAtExact: _exact, ...item }) => item), next };
}
