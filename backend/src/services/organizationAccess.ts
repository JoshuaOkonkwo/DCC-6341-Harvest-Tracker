import { httpError } from "../lib/httpError.js";
import type { Executor } from "../repositories/executor.js";
import {
  findMembershipByUser,
  findOrganizationSettings,
  lockOrganization,
} from "../repositories/organizationMemberRepository.js";
import {
  getRoleCapabilityKeys,
  listCapabilityKeys,
} from "../repositories/resourceRoleRepository.js";

export type CapabilityRequest = {
  organizationId: string;
  userId: string;
  // One capability, or several when any of them is enough.
  capability: string | string[];
  // What an active member without the capability is told.
  denied: string;
  // What everyone who isn't an active member is told. Routes that name a child (a membership, an
  // invite, a garden) pass its own message, so the answer is the same whether or not the child exists.
  notFound?: string;
};

// What a user can do in an organization: the capabilities of their role, or every capability for the
// owner. Undefined for anyone who isn't an active member.
export async function organizationAccessOf(
  executor: Executor,
  organizationId: string,
  userId: string,
) {
  const membership = await findMembershipByUser(executor, organizationId, userId);
  if (!membership || membership.status !== "active") return undefined;
  const settings = await findOrganizationSettings(executor, organizationId);
  const isOwner = settings?.ownerUserId === userId;
  const capabilities = isOwner
    ? await listCapabilityKeys(executor)
    : await getRoleCapabilityKeys(executor, membership.roleId);
  return { membership, isOwner, rank: membership.roleRank, capabilities };
}

export type Caller = NonNullable<Awaited<ReturnType<typeof organizationAccessOf>>>;

// Finds out whether the user can act on the organization with this capability. Anyone who isn't an
// active member gets a 404, so private organizations aren't revealed. Active members without the
// capability get a 403. The owner holds every capability.
export async function requireCapability(executor: Executor, request: CapabilityRequest) {
  const caller = await organizationAccessOf(executor, request.organizationId, request.userId);
  if (!caller) throw httpError(404, request.notFound ?? "Organization not found.");
  const wanted = [request.capability].flat();
  if (!wanted.some((capability) => caller.capabilities.includes(capability))) {
    throw httpError(403, request.denied);
  }
  return caller;
}

// Locks the organization for a change that must not race another one (the member limit, a member
// being removed, a role changing). The caller is checked before the lock, so people who can't act
// never get to hold it, and again after, because their role may have changed while they waited.
export async function requireCapabilityAndLock(executor: Executor, request: CapabilityRequest) {
  await requireCapability(executor, request);
  const organization = await lockOrganization(executor, request.organizationId);
  if (!organization) throw httpError(404, request.notFound ?? "Organization not found.");
  const caller = await requireCapability(executor, request);
  return { organization, caller };
}
