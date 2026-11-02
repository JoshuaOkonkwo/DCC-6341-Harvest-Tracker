import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { pageOf, parseBody, parseId, parsePage } from "../lib/requestInput.js";
import {
  attachPhoto,
  deletePhoto,
  listPhotos,
  startPhotoUpload,
} from "../services/photoService.js";

// A planting's photos. Mounted at /api/v1. File contents never pass through here: the client sends
// them straight to Storage (see "File interface" in docs/api.md).

const startUploadBody = z.strictObject({
  filename: z.string().trim().min(1).max(255),
  mediaType: z.enum(["image/jpeg", "image/png"]),
  byteSize: z.number().int().positive().max(config.PHOTO_MAX_BYTES),
});

const attachPhotoBody = z.strictObject({
  storedFileId: z.uuid(),
  caption: z.string().trim().min(1).max(500).optional(),
});

const router = Router();

router.post("/plantings/:plantingId/photo-uploads", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const plantingId = parseId(req.params.plantingId, "planting id");
  const body = parseBody(startUploadBody, req.body, "Invalid photo details");
  res.status(201).json(await startPhotoUpload(userId, plantingId, body));
});

router.post("/plantings/:plantingId/photos", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const plantingId = parseId(req.params.plantingId, "planting id");
  const body = parseBody(attachPhotoBody, req.body, "Invalid photo details");
  res.status(201).json(await attachPhoto(userId, plantingId, body));
});

router.get("/plantings/:plantingId/photos", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const plantingId = parseId(req.params.plantingId, "planting id");
  const page = await listPhotos(userId, plantingId, parsePage(req.query));
  res.json(pageOf(page.items, page.next));
});

router.delete("/photos/:photoId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  await deletePhoto(userId, parseId(req.params.photoId, "photo id"));
  res.status(204).end();
});

export default router;
