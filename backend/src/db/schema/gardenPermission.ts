import { index, pgTable, primaryKey, timestamp, uuid } from "drizzle-orm/pg-core";
import { garden } from "./garden.js";
import { organizationMembership, resourceRole } from "./organization.js";

// Overrides a member's organization-wide role for one garden. resourceRoleId is the role they act as
// there; null means no access at all. Changing it replaces the row.
export const gardenPermission = pgTable(
  "garden_permission",
  {
    organizationMembershipId: uuid()
      .notNull()
      .references(() => organizationMembership.id, { onDelete: "cascade" }),
    gardenId: uuid()
      .notNull()
      .references(() => garden.id, { onDelete: "cascade" }),
    resourceRoleId: uuid().references(() => resourceRole.id, { onDelete: "restrict" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationMembershipId, t.gardenId] }),
    index("garden_permission_garden_id_idx").on(t.gardenId),
  ],
).enableRLS();

// Gives everyone holding a role different access on one garden. accessRoleId is the role they act as
// there; null means no access at all. A member's own override (above) comes first.
export const gardenRoleOverride = pgTable(
  "garden_role_override",
  {
    gardenId: uuid()
      .notNull()
      .references(() => garden.id, { onDelete: "cascade" }),
    resourceRoleId: uuid()
      .notNull()
      .references(() => resourceRole.id, { onDelete: "restrict" }),
    accessRoleId: uuid().references(() => resourceRole.id, { onDelete: "restrict" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.gardenId, t.resourceRoleId] })],
).enableRLS();
