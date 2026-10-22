import { Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { createOrganization, updateMemberLimit } from "../services/organizationService.js";

const createOrganizationBody = z.strictObject({
  name: z.string().trim().min(1).max(100),
  organizationType: z.enum(["standard", "educational"]),
  description: z.string().trim().max(500).optional(),
  isPublic: z.boolean().optional(),
  memberLimit: z.number().int().positive().optional(),
});

const organizationIdParam = z.uuid();

const updateMemberLimitBody = z.strictObject({
  memberLimit: z.number().int().positive().nullable(),
});

const router = Router();

router.post("/", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const parsed = createOrganizationBody.safeParse(req.body);
  if (!parsed.success) {
    throw Object.assign(new Error("Invalid organization details"), { status: 400 });
  }
  const organization = await createOrganization(userId, parsed.data);
  res.status(201).json(organization);
});

router.patch("/:organizationId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const organizationId = organizationIdParam.safeParse(req.params.organizationId);
  const body = updateMemberLimitBody.safeParse(req.body);
  if (!organizationId.success || !body.success) {
    throw Object.assign(new Error("Invalid member limit update"), { status: 400 });
  }
  const updated = await updateMemberLimit(userId, organizationId.data, body.data.memberLimit);
  res.json(updated);
});

export default router;
