import { inTransaction } from "../repositories/executor.js";
import { findOrganizationSettings } from "../repositories/organizationMemberRepository.js";
import { listBuiltInRoles } from "../repositories/resourceRoleRepository.js";
import { assignableRoleNames } from "./membershipRoles.js";
import { requireCapability } from "./organizationAccess.js";

// Roles a person who manages members or permissions can choose from: the membership roles that suit
// the organization, and the access levels (Viewer, Contributor) that can be given on a garden.
export async function listOrganizationRoles(userId: string, organizationId: string) {
  return inTransaction(async (tx) => {
    await requireCapability(tx, {
      organizationId,
      userId,
      capability: ["manage_members", "manage_permissions"],
      denied: "Only members who manage the organization can see its roles.",
    });
    const organization = await findOrganizationSettings(tx, organizationId);
    const allowed = organization ? assignableRoleNames(organization.organizationType) : [];

    const roles = await listBuiltInRoles(tx);
    return roles
      .filter((role) => !role.isMembershipRole || allowed.includes(role.name))
      .map((role) => ({
        id: role.id,
        name: role.name,
        description: role.description ?? "",
        kind: role.isMembershipRole ? ("membership" as const) : ("access" as const),
      }));
  });
}
