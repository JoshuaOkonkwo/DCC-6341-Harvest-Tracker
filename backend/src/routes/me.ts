import { Router } from "express";
import { z } from "zod";

import { getAuthenticatedUserId } from "../lib/authUser.js";
import { parseBody } from "../lib/requestInput.js";
import { validationError } from "../lib/validation.js";
import { deleteAccount } from "../services/accountService.js";
import { getProfile, initializeProfile, updateProfile } from "../services/profileService.js";

const profileBody = z.strictObject({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
});

// Not trimmed: spaces can be part of a password.
const deleteAccountBody = z.strictObject({
  password: z.string().min(1).max(200),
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

// Deletes the caller's account. The password is asked again, so a phone left signed in isn't enough.
router.delete("/", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const { password } = parseBody(deleteAccountBody, req.body, "Invalid account deletion");
  await deleteAccount(userId, password);
  res.status(204).end();
});

export default router;
