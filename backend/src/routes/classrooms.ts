import { Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import {
  classroomColorField,
  descriptionField,
  nameField,
  sectionLabelField,
} from "../lib/fieldRules.js";
import {
  pageOf,
  parseBody,
  parseId,
  parseInviteListQuery,
  parsePage,
} from "../lib/requestInput.js";
import { requireSomeField } from "../lib/validation.js";
import {
  createClassroomInvite,
  listInvitesOfClassroom,
  revokeClassroomInvite,
} from "../services/classroomInviteService.js";
import {
  addClassroomGardens,
  addClassroomMembers,
  changeClassroom,
  createClassroom,
  deleteClassroom,
  getClassroom,
  listClassroomCandidatesFor,
  listGardensOfClassroom,
  listMembersOfClassroom,
  listOrganizationClassrooms,
  removeClassroomMember,
  takeGardenOffClassroom,
} from "../services/classroomService.js";

// Classes in an educational organization, their members, and the gardens they use. Mounted at
// /api/v1. A class never changes anyone's access to a garden.

const createClassroomBody = z.strictObject({
  name: nameField,
  sectionLabel: sectionLabelField.optional(),
  description: descriptionField.optional(),
  color: classroomColorField.optional(),
});

// Every field is optional, but at least one must be sent. null clears the section or description.
const updateClassroomBody = requireSomeField(
  z.strictObject({
    name: nameField.optional(),
    sectionLabel: sectionLabelField.nullable().optional(),
    description: descriptionField.nullable().optional(),
    color: classroomColorField.optional(),
    status: z.enum(["active", "archived"]).optional(),
  }),
);

const classroomListFilter = z.object({
  scope: z.enum(["mine", "all", "archived"]).default("mine"),
});

const roleFilter = z.object({ role: z.enum(["educator", "student"]) });

const addMembersBody = z.strictObject({
  role: z.enum(["educator", "student"]),
  organizationMembershipIds: z.array(z.uuid()).min(1).max(100),
});

const addGardensBody = z.strictObject({ gardenIds: z.array(z.uuid()).min(1).max(100) });

// A class code always joins as a student, so unlike an organization invite it has no role.
const createInviteBody = z.strictObject({
  expiresIn: z.enum(["1d", "7d", "30d", "never"]).optional(),
  maxUses: z.number().int().min(1).optional(),
});

const router = Router();

router.post("/organizations/:organizationId/classrooms", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const organizationId = parseId(req.params.organizationId, "organization id");
  const body = parseBody(createClassroomBody, req.body, "Invalid class details");
  res.status(201).json(await createClassroom(userId, organizationId, body));
});

router.get("/organizations/:organizationId/classrooms", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const organizationId = parseId(req.params.organizationId, "organization id");
  const { scope } = parseBody(classroomListFilter, req.query, "Invalid class filter");
  const page = await listOrganizationClassrooms(userId, organizationId, {
    scope,
    ...parsePage(req.query),
  });
  res.json(pageOf(page.items, page.next));
});

router.get("/classrooms/:classroomId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const classroomId = parseId(req.params.classroomId, "classroom id");
  res.json(await getClassroom(userId, classroomId));
});

router.patch("/classrooms/:classroomId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const classroomId = parseId(req.params.classroomId, "classroom id");
  const body = parseBody(updateClassroomBody, req.body, "Invalid class details");
  res.json(await changeClassroom(userId, classroomId, body));
});

router.delete("/classrooms/:classroomId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const classroomId = parseId(req.params.classroomId, "classroom id");
  await deleteClassroom(userId, classroomId);
  res.status(204).end();
});

router.get("/classrooms/:classroomId/members", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const classroomId = parseId(req.params.classroomId, "classroom id");
  const { role } = parseBody(roleFilter, req.query, "Invalid member filter");
  const page = await listMembersOfClassroom(userId, classroomId, { role, ...parsePage(req.query) });
  res.json(pageOf(page.items, page.next));
});

router.get("/classrooms/:classroomId/candidates", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const classroomId = parseId(req.params.classroomId, "classroom id");
  const { role } = parseBody(roleFilter, req.query, "Invalid member filter");
  const page = await listClassroomCandidatesFor(userId, classroomId, {
    role,
    ...parsePage(req.query),
  });
  res.json(pageOf(page.items, page.next));
});

router.post("/classrooms/:classroomId/members", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const classroomId = parseId(req.params.classroomId, "classroom id");
  const body = parseBody(addMembersBody, req.body, "Invalid class members");
  res.status(201).json(await addClassroomMembers(userId, classroomId, body));
});

router.delete("/classroom-members/:classroomMembershipId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const classroomMembershipId = parseId(req.params.classroomMembershipId, "class member id");
  await removeClassroomMember(userId, classroomMembershipId);
  res.status(204).end();
});

// Not paged: a class uses a handful of gardens.
router.get("/classrooms/:classroomId/gardens", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const classroomId = parseId(req.params.classroomId, "classroom id");
  res.json(pageOf(await listGardensOfClassroom(userId, classroomId), null));
});

router.post("/classrooms/:classroomId/gardens", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const classroomId = parseId(req.params.classroomId, "classroom id");
  const { gardenIds } = parseBody(addGardensBody, req.body, "Invalid gardens");
  await addClassroomGardens(userId, classroomId, gardenIds);
  res.status(204).end();
});

router.delete("/classrooms/:classroomId/gardens/:gardenId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const classroomId = parseId(req.params.classroomId, "classroom id");
  const gardenId = parseId(req.params.gardenId, "garden id");
  await takeGardenOffClassroom(userId, classroomId, gardenId);
  res.status(204).end();
});

// Codes for joining the class as a student. They're redeemed through /organization-invites/lookup
// and /organization-invites/redeem, the same as an organization's.
router.post("/classrooms/:classroomId/invites", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const classroomId = parseId(req.params.classroomId, "classroom id");
  const body = parseBody(createInviteBody, req.body, "Invalid invite");
  res.status(201).json(await createClassroomInvite(userId, classroomId, body));
});

router.get("/classrooms/:classroomId/invites", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const classroomId = parseId(req.params.classroomId, "classroom id");
  const page = await listInvitesOfClassroom(userId, classroomId, parseInviteListQuery(req.query));
  res.json(pageOf(page.items, page.next));
});

router.delete("/classrooms/:classroomId/invites/:inviteId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const classroomId = parseId(req.params.classroomId, "classroom id");
  await revokeClassroomInvite(userId, classroomId, parseId(req.params.inviteId, "invite id"));
  res.status(204).end();
});

export default router;
