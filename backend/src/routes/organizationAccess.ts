import { Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { httpError } from "../lib/httpError.js";
import { decodeCursor, encodeCursor, pageQuerySchema } from "../lib/pagination.js";
import { validationError } from "../lib/validation.js";
import {
  listGardenOverrides,
  removeGardenOverride,
  setGardenOverride,
} from "../services/gardenPermissionService.js";
import {
  createOrganizationInvite,
  listOrganizationInvites,
  revokeOrganizationInvite,
} from "../services/organizationInviteService.js";
import { listOrganizationRoles } from "../services/organizationRoleService.js";
import {
  changeMemberRole,
  listOrganizationMembers,
  reinstateMember,
  removeMember,
} from "../services/organizationMemberService.js";

// Who belongs to an organization, how they join, and which gardens they can reach: members, invites,
// and garden-level overrides. Mounted at /api/v1.

const idSchema = z.uuid();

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

const gardenOverrideBody = z.strictObject({ roleId: z.uuid() });

function parseId(value: unknown, label: string) {
  const parsed = idSchema.safeParse(value);
  if (!parsed.success) throw httpError(400, `Invalid ${label}`);
  return parsed.data;
}

function parseBody<T>(schema: z.ZodType<T>, body: unknown, summary: string) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw validationError(summary, parsed.error);
  return parsed.data;
}

// The member list can also be asked for removed members, so one can be found and reinstated.
const memberListQuery = pageQuerySchema.extend({ status: z.literal("removed").optional() });

function parsePage(query: unknown) {
  const parsed = pageQuerySchema.safeParse(query);
  if (!parsed.success) throw validationError("Invalid paging options", parsed.error);
  const { limit, cursor } = parsed.data;
  return { limit, after: cursor ? decodeCursor(cursor) : undefined };
}

function parseMemberListQuery(query: unknown) {
  const parsed = memberListQuery.safeParse(query);
  if (!parsed.success) throw validationError("Invalid paging options", parsed.error);
  const { limit, cursor, status } = parsed.data;
  return { limit, after: cursor ? decodeCursor(cursor) : undefined, status };
}

function pageOf<T>(items: T[], next: { createdAt: string; id: string } | null) {
  return { items, nextCursor: next ? encodeCursor(next) : null };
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
  const page = await listOrganizationInvites(userId, organizationId, parsePage(req.query));
  res.json(pageOf(page.items, page.next));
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
