import { Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { organizationColorField } from "../lib/fieldRules.js";
import { pageOf, parseId, parsePage } from "../lib/requestInput.js";
import { requireSomeField, validationError } from "../lib/validation.js";
import {
  createOrganization,
  getOrganization,
  listOrganizations,
  updateOrganization,
} from "../services/organizationService.js";

// member_limit is a Postgres integer, so anything larger would fail in the database instead.
const MAX_MEMBER_LIMIT = 2147483647;

// Organization names are shorter than garden and bed names, because they head the organization's
// page and its card in lists.
const organizationName = z.string().trim().min(1).max(75);

const createOrganizationBody = z.strictObject({
  name: organizationName,
  organizationType: z.enum(["standard", "educational"]),
  description: z.string().trim().max(500).optional(),
  isPublic: z.boolean().optional(),
  memberLimit: z.number().int().positive().max(MAX_MEMBER_LIMIT).optional(),
});

const organizationIdParam = z.uuid();

// Every field is optional, but at least one must be sent. null clears the description
// and removes the member limit.
const updateOrganizationBody = requireSomeField(
  z.strictObject({
    name: organizationName.optional(),
    description: z.string().trim().max(500).nullable().optional(),
    isPublic: z.boolean().optional(),
    memberLimit: z.number().int().positive().max(MAX_MEMBER_LIMIT).nullable().optional(),
    organizationType: z.enum(["standard", "educational"]).optional(),
    color: organizationColorField.nullable().optional(),
  }),
);

const router = Router();

router.post("/", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const parsed = createOrganizationBody.safeParse(req.body);
  if (!parsed.success) {
    throw validationError("Invalid organization details", parsed.error);
  }
  const organization = await createOrganization(userId, parsed.data);
  res.status(201).json(organization);
});

// The organizations the caller is an active member of, with their role in each.
router.get("/", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const page = await listOrganizations(userId, parsePage(req.query));
  res.json(pageOf(page.items, page.next));
});

router.get("/:organizationId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const organizationId = parseId(req.params.organizationId, "organization id");
  res.json(await getOrganization(userId, organizationId));
});

router.patch("/:organizationId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const organizationId = organizationIdParam.safeParse(req.params.organizationId);
  if (!organizationId.success) {
    throw Object.assign(new Error("Invalid organization id"), { status: 400 });
  }
  const body = updateOrganizationBody.safeParse(req.body);
  if (!body.success) {
    throw validationError("Invalid organization update", body.error);
  }
  const updated = await updateOrganization(userId, organizationId.data, body.data);
  res.json(updated);
});

export default router;
