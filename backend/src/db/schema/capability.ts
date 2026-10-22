import { pgTable, primaryKey, text, uuid } from "drizzle-orm/pg-core";
import { resourceRole } from "./organization.js";

// Capabilities are defined by the application and seeded by a migration; roles are assigned sets of them.
export const capability = pgTable("capability", {
  id: uuid().primaryKey().defaultRandom(),
  key: text().notNull().unique(),
  description: text().notNull(),
}).enableRLS();

export const roleCapability = pgTable(
  "role_capability",
  {
    resourceRoleId: uuid()
      .notNull()
      .references(() => resourceRole.id, { onDelete: "cascade" }),
    capabilityId: uuid()
      .notNull()
      .references(() => capability.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.resourceRoleId, t.capabilityId] })],
).enableRLS();
