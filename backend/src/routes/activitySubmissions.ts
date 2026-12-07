import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { parseBody, parseId } from "../lib/requestInput.js";
import { requireSomeField } from "../lib/validation.js";
import {
  attachEvidence,
  changeSubmission,
  detachEvidence,
  discardSubmission,
  getMySubmission,
  getSubmission,
  listStudentSubmissions,
  reopenSubmission,
  startEvidenceUpload,
  startSubmission,
  submitSubmission,
  withdrawSubmission,
} from "../services/activitySubmissionService.js";

// Students' work on classroom activities, and the versions educators review. Mounted at /api/v1.
// See docs/api.md, Activity submissions.

// The most observations one version can include.
export const MAX_SUBMISSION_OBSERVATIONS = 50;

const startSubmissionBody = z.strictObject({ plantingId: z.uuid() });

// Each observation only once.
const observationIdsField = z
  .array(z.uuid())
  .max(MAX_SUBMISSION_OBSERVATIONS)
  .refine((ids) => new Set(ids).size === ids.length, "Include each observation only once");

// Every field is optional, but at least one must be sent. observationIds replaces the whole list.
const changeSubmissionBody = requireSomeField(
  z.strictObject({
    plantingId: z.uuid().optional(),
    observationIds: observationIdsField.optional(),
  }),
);

const evidenceUploadBody = z.strictObject({
  filename: z.string().min(1).max(255),
  mediaType: z.enum(["image/jpeg", "image/png"]),
  byteSize: z.number().int().positive().max(config.PHOTO_MAX_BYTES),
});

const attachEvidenceBody = z.strictObject({
  storedFileId: z.uuid(),
  caption: z.string().trim().min(1).max(500).optional(),
});

const router = Router();

router.post("/activities/:activityId/submissions", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const activityId = parseId(req.params.activityId, "activity id");
  const body = parseBody(startSubmissionBody, req.body, "Invalid submission details");
  res.status(201).json(await startSubmission(userId, activityId, body));
});

router.get("/activities/:activityId/my-submission", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const activityId = parseId(req.params.activityId, "activity id");
  res.set("Cache-Control", "no-store");
  res.json(await getMySubmission(userId, activityId));
});

router.get("/activities/:activityId/students/:studentUserId/submissions", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const activityId = parseId(req.params.activityId, "activity id");
  const studentUserId = parseId(req.params.studentUserId, "student id");
  res.set("Cache-Control", "no-store");
  res.json({ items: await listStudentSubmissions(userId, activityId, studentUserId) });
});

router.get("/submissions/:submissionId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const submissionId = parseId(req.params.submissionId, "submission id");
  res.set("Cache-Control", "no-store");
  res.json(await getSubmission(userId, submissionId));
});

router.patch("/submissions/:submissionId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const submissionId = parseId(req.params.submissionId, "submission id");
  const body = parseBody(changeSubmissionBody, req.body, "Invalid submission details");
  res.json(await changeSubmission(userId, submissionId, body));
});

router.delete("/submissions/:submissionId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const submissionId = parseId(req.params.submissionId, "submission id");
  await discardSubmission(userId, submissionId);
  res.status(204).end();
});

router.post("/submissions/:submissionId/submit", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const submissionId = parseId(req.params.submissionId, "submission id");
  res.json(await submitSubmission(userId, submissionId));
});

router.post("/submissions/:submissionId/withdraw", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const submissionId = parseId(req.params.submissionId, "submission id");
  res.json(await withdrawSubmission(userId, submissionId));
});

// Turns the student's newest withdrawn version back into a draft, to change and hand in again.
router.post("/submissions/:submissionId/reopen", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const submissionId = parseId(req.params.submissionId, "submission id");
  res.json(await reopenSubmission(userId, submissionId));
});

router.post("/submissions/:submissionId/evidence-uploads", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const submissionId = parseId(req.params.submissionId, "submission id");
  const body = parseBody(evidenceUploadBody, req.body, "Invalid photo upload");
  res.status(201).json(await startEvidenceUpload(userId, submissionId, body));
});

router.post("/submissions/:submissionId/evidence", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const submissionId = parseId(req.params.submissionId, "submission id");
  const body = parseBody(attachEvidenceBody, req.body, "Invalid evidence details");
  res.status(201).json(await attachEvidence(userId, submissionId, body));
});

router.delete("/submissions/:submissionId/evidence/:storedFileId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const submissionId = parseId(req.params.submissionId, "submission id");
  const storedFileId = parseId(req.params.storedFileId, "file id");
  res.json(await detachEvidence(userId, submissionId, storedFileId));
});

export default router;
