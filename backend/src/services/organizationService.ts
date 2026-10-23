import {
  changeOrganization,
  createOrganizationWithManager,
  type NewOrganization,
  type OrganizationChanges,
} from "../repositories/organizationRepository.js";

export type { NewOrganization, OrganizationChanges };

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

export async function createOrganization(userId: string, input: NewOrganization) {
  return createOrganizationWithManager(userId, input);
}

export async function updateOrganization(
  userId: string,
  organizationId: string,
  changes: OrganizationChanges,
) {
  return changeOrganization(organizationId, userId, changes, (context) => {
    const { organization: org, caller, occupiedSeats } = context;

    if (!org || caller?.status !== "active") {
      throw httpError(404, "Organization not found.");
    }
    // TODO: replace with the `manage_members` capability check once capabilities exist.
    if (caller.roleName !== "Manager" || caller.roleOrganizationId !== null) {
      throw httpError(403, "Only a manager can change organization settings.");
    }

    const { memberLimit, organizationType } = changes;
    if (memberLimit !== undefined && memberLimit !== null && memberLimit < occupiedSeats) {
      throw httpError(
        409,
        `The member limit can't be lower than the ${occupiedSeats} current and invited members.`,
      );
    }
    // An educational organization stays educational. Upgrading is allowed.
    if (
      organizationType !== undefined &&
      organizationType !== org.organizationType &&
      organizationType !== "educational"
    ) {
      throw httpError(409, "An educational organization can't be changed back to standard.");
    }
  });
}
