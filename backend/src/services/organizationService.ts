import { httpError } from "../lib/httpError.js";
import { inTransaction } from "../repositories/executor.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import { countMembershipsTowardLimit } from "../repositories/organizationMemberRepository.js";
import {
  countMembershipsTowardLimitByOrganization,
  createOrganizationWithManager,
  findOrganizationOf,
  listOrganizationsOf,
  patchOrganization,
  type NewOrganization,
  type OrganizationChanges,
} from "../repositories/organizationRepository.js";
import { getCapabilityKeysByRole } from "../repositories/resourceRoleRepository.js";
import { requireCapabilityAndLock } from "./organizationAccess.js";

export type { NewOrganization, OrganizationChanges };

export type OrganizationPage = { limit: number; after?: PageCursor };

const ORGANIZATION_NOT_FOUND = "Organization not found.";

type OrganizationWithRole = NonNullable<Awaited<ReturnType<typeof findOrganizationOf>>>;

// An organization as its member sees it: its settings, how many people count toward its member
// limit, and the member's own role and everything that role may do, so a client can hide actions the
// member can't use. The API still checks them.
function organizationView(
  { roleId, roleName, ...organization }: OrganizationWithRole,
  memberCount: number,
  capabilities: string[],
) {
  return {
    ...organization,
    memberCount,
    role: { id: roleId, name: roleName },
    capabilities: [...capabilities].sort(),
  };
}

export async function createOrganization(userId: string, input: NewOrganization) {
  return createOrganizationWithManager(userId, input);
}

// The organizations the user is an active member of, newest first.
export async function listOrganizations(userId: string, page: OrganizationPage) {
  return inTransaction(async (tx) => {
    const { items, next } = await listOrganizationsOf(tx, userId, page);
    const keysByRole = await getCapabilityKeysByRole(tx, [
      ...new Set(items.map((item) => item.roleId)),
    ]);
    const counts = await countMembershipsTowardLimitByOrganization(
      tx,
      items.map((item) => item.id),
    );
    return {
      items: items.map((item) =>
        organizationView(item, counts.get(item.id) ?? 0, keysByRole.get(item.roleId) ?? []),
      ),
      next,
    };
  });
}

// One organization. Anyone who isn't an active member is told it doesn't exist.
export async function getOrganization(userId: string, organizationId: string) {
  return inTransaction(async (tx) => {
    const found = await findOrganizationOf(tx, organizationId, userId);
    if (!found) throw httpError(404, ORGANIZATION_NOT_FOUND);
    const keysByRole = await getCapabilityKeysByRole(tx, [found.roleId]);
    const memberCount = await countMembershipsTowardLimit(tx, organizationId);
    return organizationView(found, memberCount, keysByRole.get(found.roleId) ?? []);
  });
}

// Changing the settings takes manage_members, the same capability as managing who belongs. The row
// stays locked until the change is written, so the member limit can't race a new member joining.
export async function updateOrganization(
  userId: string,
  organizationId: string,
  changes: OrganizationChanges,
) {
  return inTransaction(async (tx) => {
    const { organization } = await requireCapabilityAndLock(tx, {
      organizationId,
      userId,
      capability: "manage_members",
      denied: "Only a manager can change organization settings.",
    });

    const { memberLimit, organizationType } = changes;
    if (memberLimit !== undefined && memberLimit !== null) {
      const occupiedSeats = await countMembershipsTowardLimit(tx, organizationId);
      if (memberLimit < occupiedSeats) {
        throw httpError(
          409,
          `The member limit can't be lower than the ${occupiedSeats} current and invited members.`,
        );
      }
    }
    // An educational organization stays educational. Upgrading is allowed.
    if (
      organizationType !== undefined &&
      organizationType !== organization.organizationType &&
      organizationType !== "educational"
    ) {
      throw httpError(409, "An educational organization can't be changed back to standard.");
    }

    const updated = await patchOrganization(tx, organizationId, changes);
    if (!updated) throw httpError(404, ORGANIZATION_NOT_FOUND);
    return updated;
  });
}
