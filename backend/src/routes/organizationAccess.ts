import { Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import {
  pageOf,
  parseBody,
  parseId,
  parseInviteListQuery,
  parsePage,
} from "../lib/requestInput.js";
import {
  listGardenOverrides,
  listGardenRoleAccess,
  removeGardenOverride,
  removeGardenRoleAccess,
  setGardenOverride,
  setGardenRoleAccess,
} from "../services/gardenPermissionService.js";
import {
  createOrganizationInvite,
  listOrganizationInvites,
  lookUpOrganizationInvite,
  redeemOrganizationInvite,
  revokeOrganizationInvite,
} from "../services/organizationInviteService.js";
import { listOrganizationRoles } from "../services/organizationRoleService.js";
import {
  changeMemberRole,
  leaveOrganization,
  listOrganizationMembers,
  reinstateMember,
  removeMember,
  transferOwnership,
} from "../services/organizationMemberService.js";

// Who belongs to an organization, how they join, and which gardens they can reach: members, invites,
// and garden-level overrides. Mounted at /api/v1.

// A member's role changes, or a removed member comes back. The two never mix in one request.
const updateMemberBody = z.union([
  z.strictObject({ roleId: z.uuid() }),
  z.strictObject({ status: z.literal("active") }),
]);

const createInviteBody = z.strictObject({
  roleId: z.uuid(),
  expiresIn: z.enum(["1d", "7d", "30d", "never"]).optional(),
  maxUses: z.number().int().min(1).optional(),
});

// The code goes in the body, not the address, because hosts often log addresses and a code is a
// secret. Spaces and dashes are removed later, so a typed code doesn't need to be neat.
const inviteCodeBody = z.strictObject({ token: z.string().trim().min(1).max(64) });

// null takes all access to the garden away from that member.
const gardenOverrideBody = z.strictObject({ roleId: z.uuid().nullable() });

// null takes away all access to the garden for that role.
const roleAccessBody = z.strictObject({ accessRoleId: z.uuid().nullable() });

const transferBody = z.strictObject({ membershipId: z.uuid() });

// The member list can also be asked for removed members, so one can be found and reinstated.
const memberListFilter = z.object({ status: z.literal("removed").optional() });

function parseMemberListQuery(query: unknown) {
  return {
    ...parsePage(query),
    status: parseBody(memberListFilter, query, "Invalid paging options").status,
  };
}

const router = Router();

router.get("/organizations/:organizationId/members", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const organizationId = parseId(req.params.organizationId, "organization id");
  const page = await listOrganizationMembers(
    userId,
    organizationId,
    parseMemberListQuery(req.query),
  );
  res.json(pageOf(page.items, page.next));
});

router.get("/organizations/:organizationId/roles", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const organizationId = parseId(req.params.organizationId, "organization id");
  res.json(pageOf(await listOrganizationRoles(userId, organizationId), null));
});

router.patch("/organization-members/:membershipId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const membershipId = parseId(req.params.membershipId, "membership id");
  const body = parseBody(updateMemberBody, req.body, "Invalid member update");
  const updated =
    "roleId" in body
      ? await changeMemberRole(userId, membershipId, body.roleId)
      : await reinstateMember(userId, membershipId);
  res.json(updated);
});

router.delete("/organization-members/:membershipId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  await removeMember(userId, parseId(req.params.membershipId, "membership id"));
  res.status(204).end();
});

router.post("/organizations/:organizationId/invites", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const organizationId = parseId(req.params.organizationId, "organization id");
  const body = parseBody(createInviteBody, req.body, "Invalid invite");
  const invite = await createOrganizationInvite(userId, organizationId, {
    resourceRoleId: body.roleId,
    expiresIn: body.expiresIn,
    maxUses: body.maxUses,
  });
  res.status(201).json(invite);
});

router.get("/organizations/:organizationId/invites", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const organizationId = parseId(req.params.organizationId, "organization id");
  const page = await listOrganizationInvites(
    userId,
    organizationId,
    parseInviteListQuery(req.query),
  );
  res.json(pageOf(page.items, page.next));
});

router.post("/organization-invites/lookup", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const { token } = parseBody(inviteCodeBody, req.body, "Invalid invite code");
  res.json(await lookUpOrganizationInvite(userId, token));
});

router.post("/organization-invites/redeem", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const { token } = parseBody(inviteCodeBody, req.body, "Invalid invite code");
  const { membership, joined } = await redeemOrganizationInvite(userId, token);
  res.status(joined ? 201 : 200).json(membership);
});

router.delete("/organizations/:organizationId/membership", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  await leaveOrganization(userId, parseId(req.params.organizationId, "organization id"));
  res.status(204).end();
});

router.post("/organizations/:organizationId/transfer-ownership", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const organizationId = parseId(req.params.organizationId, "organization id");
  const { membershipId } = parseBody(transferBody, req.body, "Invalid ownership transfer");
  res.json(await transferOwnership(userId, organizationId, membershipId));
});

router.get("/gardens/:gardenId/role-access", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const access = await listGardenRoleAccess(userId, parseId(req.params.gardenId, "garden id"));
  res.json(pageOf(access, null));
});

router.put("/gardens/:gardenId/role-access/:roleId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const gardenId = parseId(req.params.gardenId, "garden id");
  const roleId = parseId(req.params.roleId, "role id");
  const { accessRoleId } = parseBody(roleAccessBody, req.body, "Invalid garden access");
  res.json(await setGardenRoleAccess(userId, gardenId, roleId, accessRoleId));
});

router.delete("/gardens/:gardenId/role-access/:roleId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const gardenId = parseId(req.params.gardenId, "garden id");
  await removeGardenRoleAccess(userId, gardenId, parseId(req.params.roleId, "role id"));
  res.status(204).end();
});

router.delete("/organization-invites/:inviteId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  await revokeOrganizationInvite(userId, parseId(req.params.inviteId, "invite id"));
  res.status(204).end();
});

router.get("/gardens/:gardenId/permissions", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const overrides = await listGardenOverrides(userId, parseId(req.params.gardenId, "garden id"));
  res.json(pageOf(overrides, null));
});

router.put("/gardens/:gardenId/permissions/:membershipId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const gardenId = parseId(req.params.gardenId, "garden id");
  const membershipId = parseId(req.params.membershipId, "membership id");
  const body = parseBody(gardenOverrideBody, req.body, "Invalid garden permission");
  res.json(await setGardenOverride(userId, gardenId, membershipId, body.roleId));
});

router.delete("/gardens/:gardenId/permissions/:membershipId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  await removeGardenOverride(
    userId,
    parseId(req.params.gardenId, "garden id"),
    parseId(req.params.membershipId, "membership id"),
  );
  res.status(204).end();
});

export default router;
