import { httpError } from "../lib/httpError.js";
import { createPhotoViewUrls } from "../lib/photoStorage.js";
import { inTransaction } from "../repositories/executor.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import { countMembershipsTowardLimit } from "../repositories/organizationMemberRepository.js";
import {
  countMembershipsTowardLimitByOrganization,
  insertOrganizationWithManager,
  findOrganizationOf,
  listOrganizationsOf,
  patchOrganization,
  type NewOrganization,
  type OrganizationChanges,
} from "../repositories/organizationRepository.js";
import {
  getCapabilityKeysByRole,
  listCapabilityKeys,
} from "../repositories/resourceRoleRepository.js";
import { requireRoomToJoinOrganization, requireRoomToOwnOrganization } from "./limits.js";
import { requireCapabilityAndLock } from "./organizationAccess.js";

export type { NewOrganization, OrganizationChanges };

export type OrganizationPage = { limit: number; after?: PageCursor };

const ORGANIZATION_NOT_FOUND = "Organization not found.";

type WithPictureKeys = { bannerObjectKey: string | null; logoObjectKey: string | null };

// Swaps where each organization's banner and logo are stored for links to view them (null when it
// has none). Links aren't kept, so a client asks again once one has expired. Called outside a
// transaction, since it asks Storage.
export async function withPictureUrls<T extends WithPictureKeys>(organizations: T[]) {
  const keys = organizations.flatMap((item) =>
    [item.bannerObjectKey, item.logoObjectKey].filter((key): key is string => key !== null),
  );
  const urls = await createPhotoViewUrls(keys);
  return organizations.map(({ bannerObjectKey, logoObjectKey, ...item }) => ({
    ...item,
    bannerUrl: bannerObjectKey ? (urls.get(bannerObjectKey) ?? null) : null,
    logoUrl: logoObjectKey ? (urls.get(logoObjectKey) ?? null) : null,
  }));
}

type OrganizationWithRole = NonNullable<Awaited<ReturnType<typeof findOrganizationOf>>>;

// An organization as its member sees it: its settings, how many people count toward its member
// limit, whether they own it, and their own role and everything they may do, so a client can hide
// actions they can't use. The owner may do everything. The API still checks them.
function organizationView(
  { roleId, roleName, ...organization }: OrganizationWithRole,
  userId: string,
  memberCount: number,
  roleCapabilities: string[],
  allCapabilities: string[],
) {
  const isOwner = organization.ownerUserId === userId;
  return {
    ...organization,
    memberCount,
    isOwner,
    role: { id: roleId, name: roleName },
    capabilities: [...(isOwner ? allCapabilities : roleCapabilities)].sort(),
  };
}

export async function createOrganization(userId: string, input: NewOrganization) {
  return inTransaction(async (tx) => {
    await requireRoomToOwnOrganization(tx, userId);
    await requireRoomToJoinOrganization(tx, userId);
    return insertOrganizationWithManager(tx, userId, input);
  });
}

// The organizations the user is an active member of, newest first.
export async function listOrganizations(userId: string, page: OrganizationPage) {
  const found = await inTransaction(async (tx) => {
    const { items, next } = await listOrganizationsOf(tx, userId, page);
    const keysByRole = await getCapabilityKeysByRole(tx, [
      ...new Set(items.map((item) => item.roleId)),
    ]);
    const counts = await countMembershipsTowardLimitByOrganization(
      tx,
      items.map((item) => item.id),
    );
    const allCapabilities = await listCapabilityKeys(tx);
    return {
      items: items.map((item) =>
        organizationView(
          item,
          userId,
          counts.get(item.id) ?? 0,
          keysByRole.get(item.roleId) ?? [],
          allCapabilities,
        ),
      ),
      next,
    };
  });
  return { items: await withPictureUrls(found.items), next: found.next };
}

// One organization. Anyone who isn't an active member is told it doesn't exist.
export async function getOrganization(userId: string, organizationId: string) {
  const found = await inTransaction(async (tx) => {
    const found = await findOrganizationOf(tx, organizationId, userId);
    if (!found) throw httpError(404, ORGANIZATION_NOT_FOUND);
    const keysByRole = await getCapabilityKeysByRole(tx, [found.roleId]);
    const memberCount = await countMembershipsTowardLimit(tx, organizationId);
    return organizationView(
      found,
      userId,
      memberCount,
      keysByRole.get(found.roleId) ?? [],
      await listCapabilityKeys(tx),
    );
  });
  const [withUrls] = await withPictureUrls([found]);
  return withUrls!;
}

// Changing the settings takes manage_organization. The row stays locked until the change is
// written, so the member limit can't race a new member joining. Becoming educational turns classes on
// and changes nobody's role.
export async function updateOrganization(
  userId: string,
  organizationId: string,
  changes: OrganizationChanges,
) {
  return inTransaction(async (tx) => {
    const { organization } = await requireCapabilityAndLock(tx, {
      organizationId,
      userId,
      capability: "manage_organization",
      denied: "Your role can't change this organization's settings.",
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
    // The pictures are changed through their own endpoints, and come back with links from GET.
    const { bannerStoredFileId: _banner, logoStoredFileId: _logo, ...settings } = updated;
    return settings;
  });
}
