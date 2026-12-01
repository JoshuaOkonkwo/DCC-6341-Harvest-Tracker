import { z } from "zod";
import { httpError } from "./httpError.js";
import { decodeCursor, encodeCursor, pageQuerySchema, type PageCursor } from "./pagination.js";
import { validationError } from "./validation.js";

// Reading what a request sends. Anything invalid becomes a 400.

const idSchema = z.uuid();

export function parseId(value: unknown, label: string) {
  const parsed = idSchema.safeParse(value);
  if (!parsed.success) throw httpError(400, `Invalid ${label}`);
  return parsed.data;
}

export function parseBody<T>(schema: z.ZodType<T>, body: unknown, summary: string) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw validationError(summary, parsed.error);
  return parsed.data;
}

// The ?limit= and ?cursor= of a collection, as the limit and the position to carry on from.
export function parsePage(query: unknown) {
  const parsed = pageQuerySchema.safeParse(query);
  if (!parsed.success) throw validationError("Invalid paging options", parsed.error);
  const { limit, cursor } = parsed.data;
  return { limit, after: cursor ? decodeCursor(cursor) : undefined };
}

// An invite list's paging, and whether `?status=all` asks for the revoked, expired, and used-up
// invites too. Without it, only working invites are listed.
const inviteListFilter = z.object({ status: z.literal("all").optional() });

export function parseInviteListQuery(query: unknown) {
  return {
    ...parsePage(query),
    all: parseBody(inviteListFilter, query, "Invalid paging options").status === "all",
  };
}

// A collection response: the items, and the cursor for the next page (null on the last one).
export function pageOf<T>(items: T[], next: PageCursor | null) {
  return { items, nextCursor: next ? encodeCursor(next) : null };
}

// ?timeZone=, the viewer's IANA time zone (such as "America/Chicago"), for working out which day
// it is for them. UTC when left out.
export const timeZoneQuery = z.object({
  timeZone: z
    .string()
    .refine((timeZone) => {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone });
        return true;
      } catch {
        return false;
      }
    }, "Invalid time zone.")
    .default("UTC"),
});
