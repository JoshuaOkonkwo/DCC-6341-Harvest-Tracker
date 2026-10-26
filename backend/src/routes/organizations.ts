import { Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { validationError } from "../lib/validation.js";
import { createOrganization, updateOrganization } from "../services/organizationService.js";

const createOrganizationBody = z.strictObject({
  name: z.string().trim().min(1).max(100),
  organizationType: z.enum(["standard", "educational"]),
  description: z.string().trim().max(500).optional(),
  isPublic: z.boolean().optional(),
  memberLimit: z.number().int().positive().optional(),
});

const organizationIdParam = z.uuid();

// Every field is optional, but at least one must be sent. null clears the description
// and removes the member limit.
const updateOrganizationBody = z
  .strictObject({
    name: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    isPublic: z.boolean().optional(),
    memberLimit: z.number().int().positive().nullable().optional(),
    organizationType: z.enum(["standard", "educational"]).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: "Provide at least one field to change",
  });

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
