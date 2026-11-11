import { httpError } from "../lib/httpError.js";
import type { Executor } from "../repositories/executor.js";
import { findRoleById } from "../repositories/resourceRoleRepository.js";

// The fixed roles a member can hold in each kind of organization. Educator and Student take the place
// of Manager and Contributor in an educational organization.
const ROLE_NAMES_BY_ORGANIZATION_TYPE = {
  standard: ["Manager", "Contributor", "Viewer"],
  educational: ["Educator", "Student", "Viewer"],
} as const;

// The roles a member can be given on a single garden, in place of their own: a garden-level access
// level, whatever kind of organization it is.
const ACCESS_LEVEL_NAMES = ["Viewer", "Contributor"] as const;

// The role a new owner is given, so the role they're shown matches what they can do.
const TOP_ROLE_NAME = { standard: "Manager", educational: "Educator" } as const;

export type OrganizationType = keyof typeof ROLE_NAMES_BY_ORGANIZATION_TYPE;

export function assignableRoleNames(organizationType: OrganizationType): readonly string[] {
  return ROLE_NAMES_BY_ORGANIZATION_TYPE[organizationType];
}

export function isAccessLevelName(name: string) {
  return (ACCESS_LEVEL_NAMES as readonly string[]).includes(name);
}

export function topRoleName(organizationType: OrganizationType) {
  return TOP_ROLE_NAME[organizationType];
}

// Where someone stands in the organization. The owner is above every rank.
export type Standing = { isOwner: boolean; rank: number };

// Whether someone can manage a person or role of this rank: change it, remove it, or change its
// access. Only someone strictly above can, so people of the same rank can't touch each other.
export function outranks(caller: Standing, rank: number) {
  return caller.isOwner || caller.rank > rank;
}

// Whether someone can give out a role of this rank: up to their own, never above it.
export function canGrant(caller: Standing, rank: number) {
  return caller.isOwner || rank <= caller.rank;
}

// A built-in role a member of this kind of organization can hold, and that the caller may give.
export async function requireAssignableRole(
  executor: Executor,
  organizationType: OrganizationType,
  roleId: string,
  caller: Standing,
) {
  const role = await findRoleById(executor, roleId);
  if (!role || !role.isMembershipRole || role.organizationId !== null) {
    throw httpError(400, "Choose a valid role for the member.");
  }
  if (!assignableRoleNames(organizationType).includes(role.name)) {
    throw httpError(400, `The ${role.name} role isn't available in this kind of organization.`);
  }
  if (!canGrant(caller, role.rank)) {
    throw httpError(403, "You can only give roles at or below your own.");
  }
  return role;
}

// A built-in role that can be given on a single garden, and that the caller may give.
export async function requireAccessLevel(executor: Executor, roleId: string, caller: Standing) {
  const role = await findRoleById(executor, roleId);
  if (!role || role.organizationId !== null || !isAccessLevelName(role.name)) {
    throw httpError(400, "Choose Viewer or Contributor.");
  }
  if (!canGrant(caller, role.rank)) {
    throw httpError(403, "You can only give access at or below your own role.");
  }
  return role;
}
