import { integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { profile } from "./profile.js";

// How many tries one account has used on one action in the current window. The table holds at most
// one row per account and action, because a new window reuses the row, so nothing needs cleaning up.
export const rateLimitCounter = pgTable(
  "rate_limit_counter",
  {
    userId: uuid()
      .notNull()
      .references(() => profile.id, { onDelete: "cascade" }),
    action: text().notNull(),
    attempts: integer().notNull(),
    windowStartedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.action] })],
).enableRLS();
