import {
  changeMemberLimit,
  createOrganizationWithManager,
  type NewOrganization,
} from "../repositories/organizationRepository.js";

export type { NewOrganization };

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

export async function createOrganization(userId: string, input: NewOrganization) {
  return createOrganizationWithManager(userId, input);
}

export async function updateMemberLimit(
  userId: string,
  organizationId: string,
  memberLimit: number | null,
) {
  return changeMemberLimit(organizationId, userId, memberLimit, (context) => {
    if (!context.organization || context.caller?.status !== "active") {
      throw httpError(404, "Organization not found.");
    }
    // TODO: replace with the `manage_members` capability check once capabilities exist.
    if (context.caller.roleName !== "Manager" || context.caller.roleOrganizationId !== null) {
      throw httpError(403, "Only a manager can change the member limit.");
    }
    if (memberLimit !== null && memberLimit < context.occupiedSeats) {
      throw httpError(
        409,
        `The member limit can't be lower than the ${context.occupiedSeats} current and invited members.`,
      );
    }
  });
}
