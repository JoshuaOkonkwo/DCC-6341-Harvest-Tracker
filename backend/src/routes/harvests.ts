import { Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { pastDayField, positiveAmountField, unitField } from "../lib/fieldRules.js";
import { pageOf, parseBody, parseId, parsePage } from "../lib/requestInput.js";
import { requireSomeField } from "../lib/validation.js";
import {
  createHarvest,
  deleteHarvest,
  getHarvest,
  listHarvests,
  updateHarvestDetails,
} from "../services/harvestService.js";
import {
  calculateYieldComparison,
  getCurrentYield,
  listPreviousYields,
} from "../services/yieldComparisonService.js";

// A planting's harvests, recorded and listed through the planting, and read, changed, or deleted by
// id. Mounted at /api/v1.

// The most photos one harvest can hold.
const MAX_PHOTOS = 10;

// An optional text field that was left empty is stored as nothing.
const emptyAsNull = (value: string) => (value === "" ? null : value);

const destination = z.string().trim().max(100).transform(emptyAsNull);
const notes = z.string().trim().max(2000).transform(emptyAsNull);

// A file already uploaded through POST /plantings/:plantingId/photo-uploads, to attach.
const photo = z.strictObject({
  storedFileId: z.uuid(),
  caption: z.string().trim().min(1).max(500).optional(),
});

const createHarvestBody = z
  .strictObject({
    // The day it was harvested, which can't be after today. Checked against the planting's date by
    // the service.
    harvestedAt: pastDayField,
    yieldQuantity: positiveAmountField,
    yieldUnit: unitField,
    // Where the harvest went, such as "Cafeteria" or "Donated". Free text.
    destination: destination.optional(),
    notes: notes.optional(),
    photos: z.array(photo).max(MAX_PHOTOS).default([]),
  })
  .superRefine((body, ctx) => {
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
  });

// Every field is optional, but at least one must be sent. null (or empty text) clears destination
// and notes. Photos aren't changed here: each is deleted through DELETE /photos/:photoId.
const updateHarvestBody = requireSomeField(
  z.strictObject({
    harvestedAt: pastDayField.optional(),
    yieldQuantity: positiveAmountField.optional(),
    yieldUnit: unitField.optional(),
    destination: destination.nullable().optional(),
    notes: notes.nullable().optional(),
  }),
);

const currentYieldQuery = z.strictObject({ unit: unitField.optional() });
const yieldComparisonBody = z.strictObject({
  unit: unitField,
  baseline: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("manual"), quantity: positiveAmountField, unit: unitField }),
    z.strictObject({ kind: z.literal("historical"), plantingId: z.uuid() }),
  ]),
});

const router = Router();

router.get("/plantings/:plantingId/yield", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const plantingId = parseId(req.params.plantingId, "planting id");
  const { unit } = parseBody(currentYieldQuery, req.query, "Invalid yield options");
  res.json(await getCurrentYield(userId, plantingId, unit));
});

router.get("/plantings/:plantingId/yield/history", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const plantingId = parseId(req.params.plantingId, "planting id");
  const page = await listPreviousYields(userId, plantingId, parsePage(req.query));
  res.json(pageOf(page.items, page.next));
});

router.post("/plantings/:plantingId/yield/comparison", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const plantingId = parseId(req.params.plantingId, "planting id");
  const body = parseBody(yieldComparisonBody, req.body, "Invalid yield comparison");
  res.json(await calculateYieldComparison(userId, plantingId, body));
});

router.get("/plantings/:plantingId/harvests", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const plantingId = parseId(req.params.plantingId, "planting id");
  const page = await listHarvests(userId, plantingId, parsePage(req.query));
  res.json(pageOf(page.items, page.next));
});

router.post("/plantings/:plantingId/harvests", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const plantingId = parseId(req.params.plantingId, "planting id");
  const body = parseBody(createHarvestBody, req.body, "Invalid harvest details");
  res.status(201).json(await createHarvest(userId, plantingId, body));
});

router.get("/harvests/:harvestId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  res.json(await getHarvest(userId, parseId(req.params.harvestId, "harvest id")));
});

router.patch("/harvests/:harvestId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const harvestId = parseId(req.params.harvestId, "harvest id");
  const body = parseBody(updateHarvestBody, req.body, "Invalid harvest details");
  res.json(await updateHarvestDetails(userId, harvestId, body));
});

router.delete("/harvests/:harvestId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  await deleteHarvest(userId, parseId(req.params.harvestId, "harvest id"));
  res.status(204).end();
});

export default router;
