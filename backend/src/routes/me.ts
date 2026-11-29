import { Router } from "express";
import { z } from "zod";

import { getAuthenticatedUserId } from "../lib/authUser.js";
import { validationError } from "../lib/validation.js";
import { getProfile, initializeProfile, updateProfile } from "../services/profileService.js";

const profileBody = z.strictObject({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
});

const router = Router();

// Fallback for a missing profile. The handle_new_user trigger (drizzle/0002) normally creates
// it at sign-up, so this usually returns the existing profile with 200.
router.post("/", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const parsed = profileBody.safeParse(req.body);
  if (!parsed.success) {
    throw validationError("Invalid profile information", parsed.error);
  }
  const result = await initializeProfile(userId, parsed.data.firstName, parsed.data.lastName);
  res.status(result.created ? 201 : 200).json(result.profile);
});

router.get("/", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const profile = await getProfile(userId);
  res.json(profile);
});

router.patch("/", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const parsed = profileBody.safeParse(req.body);
  if (!parsed.success) {
    throw validationError("Invalid profile information", parsed.error);
  }
  const profile = await updateProfile(userId, parsed.data.firstName, parsed.data.lastName);
  res.json(profile);
});

export default router;
