import { Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { GROWTH_STAGES } from "../lib/growthStages.js";
import { parseBody, parseId } from "../lib/requestInput.js";
import {
  listMilestones,
  markStage,
  recordMilestoneViews,
  unmarkMilestone,
} from "../services/milestoneService.js";

// A planting's growth stages: listed and marked through the planting, unmarked by id, and the
// congratulations the caller has seen. Mounted at /api/v1.

// Any stage is accepted here, so a stage reached automatically is refused by the service with a
// message saying how it is reached.
const markStageBody = z.strictObject({
  stage: z.enum(GROWTH_STAGES),
  // A date-time with a time zone, such as "2026-04-02T15:00:00.000Z".
  reachedAt: z.iso.datetime({ offset: true }),
});

const router = Router();

router.get("/plantings/:plantingId/milestones", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  res.json(await listMilestones(userId, parseId(req.params.plantingId, "planting id")));
});

router.post("/plantings/:plantingId/milestones", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const plantingId = parseId(req.params.plantingId, "planting id");
  const body = parseBody(markStageBody, req.body, "Invalid milestone details");
  res.status(201).json(await markStage(userId, plantingId, body));
});

router.delete("/milestones/:milestoneId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  await unmarkMilestone(userId, parseId(req.params.milestoneId, "milestone id"));
  res.status(204).end();
});

router.post("/plantings/:plantingId/milestone-views", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  await recordMilestoneViews(userId, parseId(req.params.plantingId, "planting id"));
  res.status(204).end();
});

export default router;
