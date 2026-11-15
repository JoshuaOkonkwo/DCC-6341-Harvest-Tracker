import { inTransaction } from "../repositories/executor.js";
import { listBuiltInRoles } from "../repositories/resourceRoleRepository.js";
import { canGrant, isAccessLevelName, isMembershipRoleName } from "./membershipRoles.js";
import { requireCapability } from "./organizationAccess.js";

// The fixed roles of the organization, as the caller sees them:
// - membership: a member can hold it
// - accessLevel: it can be given on a single garden (Viewer and Contributor)
// - assignable: the caller may give it, which they can up to their own rank
// Highest rank first.
export async function listOrganizationRoles(userId: string, organizationId: string) {
  return inTransaction(async (tx) => {
    const caller = await requireCapability(tx, {
      organizationId,
      userId,
      capability: ["manage_members", "manage_permissions"],
      denied: "Only members who manage the organization can see its roles.",
    });
    const roles = await listBuiltInRoles(tx);
    return roles
      .filter((role) => isMembershipRoleName(role.name) || isAccessLevelName(role.name))
      .sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name))
      .map((role) => ({
        id: role.id,
        name: role.name,
        description: role.description ?? "",
        membership: isMembershipRoleName(role.name),
        accessLevel: isAccessLevelName(role.name),
        assignable: canGrant(caller, role.rank),
      }));
  });
}
