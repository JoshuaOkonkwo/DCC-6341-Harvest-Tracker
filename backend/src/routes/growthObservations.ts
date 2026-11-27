import { Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { pageOf, parseBody, parseId, parsePage } from "../lib/requestInput.js";
import { requireSomeField } from "../lib/validation.js";
import {
  createObservation,
  deleteObservation,
  getObservation,
  listObservations,
  updateObservationDetails,
} from "../services/growthObservationService.js";

// A planting's growth observations, recorded and listed through the planting, and read, changed,
// and deleted by id.
// Mounted at /api/v1.

// The most measurements and photos one observation can hold.
const MAX_MEASUREMENTS = 20;
const MAX_PHOTOS = 10;

const notes = z
  .string()
  .trim()
  .max(2000)
  .transform((value) => (value === "" ? null : value));

// Kept as text so the value is stored exactly as written, such as "18" or "4.25". 0 is allowed: a
// count or size can be zero.
const measurementValue = z
  .string()
  .trim()
  .max(20)
  .regex(/^\d+(\.\d+)?$/, "Must be a number of 0 or more, such as 18 or 4.25");

// metricName and unit are free text, so custom metrics and units work. A unit of "count" is counted,
// not measured, so it must be a whole number.
const measurement = z
  .strictObject({
    metricName: z.string().trim().min(1).max(100),
    value: measurementValue,
    unit: z.string().trim().min(1).max(50),
  })
  .refine((m) => m.unit.toLowerCase() !== "count" || /^\d+$/.test(m.value), {
    message: "A count must be a whole number",
    path: ["value"],
  });

// A file already uploaded through POST /plantings/:plantingId/photo-uploads, to attach.
const photo = z.strictObject({
  storedFileId: z.uuid(),
  caption: z.string().trim().min(1).max(500).optional(),
});

// One value per metric, so a chart of that metric has one point for this observation.
function requireOneValuePerMetric(measurements: { metricName: string }[], ctx: z.RefinementCtx) {
  const seen = new Set<string>();
  measurements.forEach((m, index) => {
    const key = m.metricName.toLowerCase();
    if (seen.has(key)) {
      ctx.addIssue({
        code: "custom",
        message: "Each metric can be recorded once per observation",
        path: ["measurements", index, "metricName"],
      });
    }
    seen.add(key);
  });
}

const createObservationBody = z
  .strictObject({
    // A date-time with a time zone, such as "2026-04-14T09:30:00.000Z".
    observedAt: z.iso.datetime({ offset: true }),
    notes: notes.optional(),
    measurements: z.array(measurement).max(MAX_MEASUREMENTS).default([]),
    photos: z.array(photo).max(MAX_PHOTOS).default([]),
  })
  .superRefine((body, ctx) => {
    if (!body.notes && body.measurements.length === 0 && body.photos.length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "Add notes, a measurement, or a photo",
      });
    }
    const files = new Set<string>();
    body.photos.forEach((p, index) => {
      if (files.has(p.storedFileId)) {
        ctx.addIssue({
          code: "custom",
          message: "Each photo can be added once",
          path: ["photos", index, "storedFileId"],
        });
      }
      files.add(p.storedFileId);
    });
    requireOneValuePerMetric(body.measurements, ctx);
  });

// Every field is optional, but at least one must be sent. null (or empty text) clears the notes.
// measurements replaces them all, so an empty list removes them. Photos aren't changed here: each is
// deleted through DELETE /photos/:photoId. The service checks the observation still holds
// something.
const updateObservationBody = requireSomeField(
  z.strictObject({
    observedAt: z.iso.datetime({ offset: true }).optional(),
    notes: notes.nullable().optional(),
    measurements: z.array(measurement).max(MAX_MEASUREMENTS).optional(),
  }),
).superRefine((body, ctx) => {
  if (body.measurements) requireOneValuePerMetric(body.measurements, ctx);
});

const router = Router();

router.get("/plantings/:plantingId/observations", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const plantingId = parseId(req.params.plantingId, "planting id");
  const page = await listObservations(userId, plantingId, parsePage(req.query));
  res.json(pageOf(page.items, page.next));
});

router.post("/plantings/:plantingId/observations", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const plantingId = parseId(req.params.plantingId, "planting id");
  const body = parseBody(createObservationBody, req.body, "Invalid observation details");
  res.status(201).json(await createObservation(userId, plantingId, body));
});

router.get("/observations/:observationId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  res.json(await getObservation(userId, parseId(req.params.observationId, "observation id")));
});

router.patch("/observations/:observationId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const observationId = parseId(req.params.observationId, "observation id");
  const body = parseBody(updateObservationBody, req.body, "Invalid observation details");
  res.json(await updateObservationDetails(userId, observationId, body));
});

router.delete("/observations/:observationId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  await deleteObservation(userId, parseId(req.params.observationId, "observation id"));
  res.status(204).end();
});

export default router;
