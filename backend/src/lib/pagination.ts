import { z } from "zod";
import { httpError } from "./httpError.js";

// Query parameters for a collection: ?limit=&cursor=. Each endpoint uses the same maximum.
export const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().optional(),
});

// The text form Postgres gives a timestamptz, for example "2026-10-22 17:01:34.123456+00". It is cast
// back to a timestamp in SQL, so anything else would reach the database and fail there.
const POSTGRES_TIMESTAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?([+-]\d{2}(:\d{2})?)?$/;

const cursorSchema = z.object({ createdAt: z.string().regex(POSTGRES_TIMESTAMP), id: z.uuid() });

// Where the previous page ended. createdAt is the database's own text for the timestamp, because a
// JS Date would drop microseconds and make the last row of a page appear again on the next one.
export type PageCursor = z.infer<typeof cursorSchema>;

// A cursor is handed to clients as an opaque string, so the position inside it can change later.
export function encodeCursor(cursor: PageCursor) {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

export function decodeCursor(text: string): PageCursor {
  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(text, "base64url").toString("utf8")));
  } catch {
    throw httpError(400, "Invalid cursor.");
  }
}
