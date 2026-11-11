import { and, eq, inArray, isNull } from "drizzle-orm";
import { capability, resourceRole, roleCapability } from "../db/schema/index.js";
import type { Executor } from "./executor.js";

export async function findBuiltInRole(executor: Executor, name: string) {
  const [role] = await executor
    .select()
    .from(resourceRole)
    .where(and(isNull(resourceRole.organizationId), eq(resourceRole.name, name)));
  return role;
}

export async function getRoleCapabilityKeys(executor: Executor, roleId: string) {
  const rows = await executor
    .select({ key: capability.key })
    .from(roleCapability)
    .innerJoin(capability, eq(capability.id, roleCapability.capabilityId))
    .where(eq(roleCapability.resourceRoleId, roleId));
  return rows.map((row) => row.key);
}

export async function listBuiltInMembershipRoles(executor: Executor) {
  return executor
    .select()
    .from(resourceRole)
    .where(and(isNull(resourceRole.organizationId), eq(resourceRole.isMembershipRole, true)));
}

export async function findRoleById(executor: Executor, roleId: string) {
  const [role] = await executor.select().from(resourceRole).where(eq(resourceRole.id, roleId));
  return role;
}

// Everything the application seeds, including the access levels that aren't membership roles.
export async function listBuiltInRoles(executor: Executor) {
  return executor.select().from(resourceRole).where(isNull(resourceRole.organizationId));
}

// The capability keys of several roles at once, as a map from role id.
export async function getCapabilityKeysByRole(executor: Executor, roleIds: string[]) {
  const keys = new Map<string, string[]>();
  if (roleIds.length === 0) return keys;
  const rows = await executor
    .select({ roleId: roleCapability.resourceRoleId, key: capability.key })
    .from(roleCapability)
    .innerJoin(capability, eq(capability.id, roleCapability.capabilityId))
    .where(inArray(roleCapability.resourceRoleId, roleIds));
  for (const row of rows) keys.set(row.roleId, [...(keys.get(row.roleId) ?? []), row.key]);
  return keys;
}

// Every capability the application has: what an organization's owner holds.
export async function listCapabilityKeys(executor: Executor) {
  const rows = await executor.select({ key: capability.key }).from(capability);
  return rows.map((row) => row.key).sort();
}
