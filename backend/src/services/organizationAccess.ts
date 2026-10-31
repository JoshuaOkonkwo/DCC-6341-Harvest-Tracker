import { httpError } from "../lib/httpError.js";
import type { Executor } from "../repositories/executor.js";
import {
  findMembershipByUser,
  lockOrganization,
} from "../repositories/organizationMemberRepository.js";
import { getRoleCapabilityKeys } from "../repositories/resourceRoleRepository.js";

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

export async function roleHasCapability(executor: Executor, roleId: string, capability: string) {
  return (await getRoleCapabilityKeys(executor, roleId)).includes(capability);
}

// Finds out whether the user can act on the organization with this capability. Anyone who isn't an
// active member gets a 404, so private organizations aren't revealed. Active members without the
// capability get a 403.
export async function requireCapability(executor: Executor, request: CapabilityRequest) {
  const caller = await findMembershipByUser(executor, request.organizationId, request.userId);
  if (!caller || caller.status !== "active") {
    throw httpError(404, request.notFound ?? "Organization not found.");
  }
  const held = await getRoleCapabilityKeys(executor, caller.roleId);
  const wanted = [request.capability].flat();
  if (!wanted.some((capability) => held.includes(capability))) {
    throw httpError(403, request.denied);
  }
  return caller;
}

// Locks the organization for a change that must not race another one (the last manager, the member
// limit, a member being removed). The caller is checked before the lock, so people who can't act
// never get to hold it, and again after, because their role may have changed while they waited.
export async function requireCapabilityAndLock(executor: Executor, request: CapabilityRequest) {
  await requireCapability(executor, request);
  const organization = await lockOrganization(executor, request.organizationId);
  if (!organization) throw httpError(404, request.notFound ?? "Organization not found.");
  const caller = await requireCapability(executor, request);
  return { organization, caller };
}
