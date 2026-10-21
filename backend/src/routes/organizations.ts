import { Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { createOrganization } from "../services/organizationService.js";

const createOrganizationBody = z.strictObject({
  name: z.string().trim().min(1).max(100),
  organizationType: z.enum(["standard", "educational"]),
  description: z.string().trim().max(500).optional(),
  isPublic: z.boolean().optional(),
  memberLimit: z.number().int().positive().optional(),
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

export default router;
