import { httpError } from "../lib/httpError.js";
import type { Executor } from "../repositories/executor.js";
import { findRoleById } from "../repositories/resourceRoleRepository.js";

// Educator and Student only make sense in an educational organization.
const ROLE_NAMES_BY_ORGANIZATION_TYPE = {
  standard: ["Manager", "Member"],
  educational: ["Manager", "Member", "Educator", "Student"],
} as const;

export type OrganizationType = keyof typeof ROLE_NAMES_BY_ORGANIZATION_TYPE;

export function assignableRoleNames(organizationType: OrganizationType): readonly string[] {
  return ROLE_NAMES_BY_ORGANIZATION_TYPE[organizationType];
}

// Only built-in roles exist so far; custom roles are planned for later.
export async function requireAssignableRole(
  executor: Executor,
  organizationType: OrganizationType,
  roleId: string,
) {
  const role = await findRoleById(executor, roleId);
  if (!role || !role.isMembershipRole || role.organizationId !== null) {
    throw httpError(400, "Choose a valid role for the member.");
  }
  if (!assignableRoleNames(organizationType).includes(role.name)) {
    throw httpError(400, `The ${role.name} role isn't available in this kind of organization.`);
  }
  return role;
}
