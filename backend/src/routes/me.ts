import { Router } from "express";
import { z } from "zod";

import { initializeProfile } from "../services/profileService.js";
import { findProfileById } from "../repositories/profileRepository.js";

const router = Router();

const profileSchema = z
  .object({
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
  })
  .strict();

router.post("/", async (req, res) => {
  // Defense in depth: ensure authentication ran.
  if (!req.user) {
    res.status(401).json({
      error: "Authentication required.",
    });
    return;
  }

  // Validate request body.
  const parsed = profileSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid profile information.",
    });
    return;
  }

  // Obtain identity from verified authentication.
  const userId = req.user.id;

  // Initialize the authenticated user's profile.
  const result = await initializeProfile(userId, parsed.data.firstName, parsed.data.lastName);

  // Determine the correct HTTP status.
  const statusCode = result.created ? 201 : 200;

  res.status(statusCode).json(result.profile);
});

router.get("/", async (req, res) => {
  if (!req.user) {
    res.status(401).json({
      error: "Authentication required.",
    });
    return;
  }

  const profile = await findProfileById(req.user.id);

  if (!profile) {
    res.status(404).json({
      error: "Profile not found.",
    });
    return;
  }

  res.status(200).json(profile);
});

export default router;
