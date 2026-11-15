import { Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { gridPositionField, nameField } from "../lib/fieldRules.js";
import { pageOf, parseBody, parseId, parsePage } from "../lib/requestInput.js";
import { requireSomeField } from "../lib/validation.js";
import {
  createPlanting,
  deletePlanting,
  getPlanting,
  listPlantings,
  listUnits,
  MAX_MOVES,
  movePlantings,
  updatePlanting,
} from "../services/plantingService.js";

// Plantings, created and listed through their bed, and changed or deleted by id. Mounted at /api/v1.
// Their photos are in photos.ts.

// An optional text field that was left empty is stored as nothing.
const emptyAsNull = (value: string) => (value === "" ? null : value);
const variety = z.string().trim().max(100).transform(emptyAsNull);
const notes = z.string().trim().max(2000).transform(emptyAsNull);
// The earliest time zone (UTC+14) is the first to reach each new day.
const EARLIEST_OFFSET_MS = 14 * 60 * 60 * 1000;

// Today somewhere on Earth, as "YYYY-MM-DD": the day in the earliest time zone.
function latestToday() {
  return new Date(Date.now() + EARLIEST_OFFSET_MS).toISOString().slice(0, 10);
}

// A date-time with a time zone, such as "2026-03-15T12:00:00.000Z". The day is what matters (the app
// sends noon UTC), and it can't be after today, since a planting records what was planted. Today is
// counted in the earliest time zone, so nobody's today is refused. Zod runs this check even when the
// text failed the date-time check, so text that isn't a date is left to that check's error.
function notAfterToday(value: string) {
  const time = Date.parse(value);
  return Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) <= latestToday();
}

const plantedAt = z.iso.datetime({ offset: true }).refine(notAfterToday, "Can't be in the future");
// Kept as text so the amount is stored exactly, such as "6" or "2.5".
const initialQuantity = z
  .string()
  .trim()
  .max(20)
  .regex(/^\d+(\.\d+)?$/, "Must be a number such as 6 or 2.5")
  .refine((value) => Number(value) > 0, "Must be greater than 0");
const initialQuantityUnit = z.string().trim().min(1).max(50);
// Which growth stages apply to the planting (docs/data-model.md, Milestone).
const cropCategory = z.enum(["leafy_green", "fruiting", "root"]);
const plantingMethod = z.enum(["seed", "transplant"]);

const createPlantingBody = z.strictObject({
  cropName: nameField,
  variety: variety.optional(),
  cropCategory,
  plantingMethod,
  plantedAt,
  initialQuantity,
  initialQuantityUnit,
  notes: notes.optional(),
  gridRow: gridPositionField,
  gridColumn: gridPositionField,
});

// Every field is optional, but at least one must be sent. null clears variety and notes. The row and
// column move the planting to another cell, so they are given together. status "completed"
// finishes it, which frees its cell; "active" reopens it.
const updatePlantingBody = requireSomeField(
  z
    .strictObject({
      cropName: nameField.optional(),
      variety: variety.nullable().optional(),
      cropCategory: cropCategory.optional(),
      plantingMethod: plantingMethod.optional(),
      plantedAt: plantedAt.optional(),
      initialQuantity: initialQuantity.optional(),
      initialQuantityUnit: initialQuantityUnit.optional(),
      notes: notes.nullable().optional(),
      gridRow: gridPositionField.optional(),
      gridColumn: gridPositionField.optional(),
      status: z.enum(["active", "completed"]).optional(),
    })
    .refine((body) => (body.gridRow === undefined) === (body.gridColumn === undefined), {
      message: "Give both gridRow and gridColumn, or neither",
    }),
);

// Each planting appears once, both in the moves and in the snapshot they were based on.
const positions = z
  .array(
    z.strictObject({
      plantingId: z.uuid(),
      gridRow: gridPositionField,
      gridColumn: gridPositionField,
    }),
  )
  .max(MAX_MOVES)
  .refine((items) => new Set(items.map((p) => p.plantingId)).size === items.length, {
    message: "Give each planting once",
  });
const moveBody = z.strictObject({
  moves: positions.min(1),
  expectedPositions: positions,
});

const router = Router();

router.get("/garden-beds/:gardenBedId/plantings", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const gardenBedId = parseId(req.params.gardenBedId, "garden bed id");
  const page = await listPlantings(userId, gardenBedId, parsePage(req.query));
  res.json(pageOf(page.items, page.next));
});

router.post("/garden-beds/:gardenBedId/plantings", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const gardenBedId = parseId(req.params.gardenBedId, "garden bed id");
  const body = parseBody(createPlantingBody, req.body, "Invalid planting details");
  res.status(201).json(await createPlanting(userId, gardenBedId, body));
});

router.patch("/garden-beds/:gardenBedId/planting-positions", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const gardenBedId = parseId(req.params.gardenBedId, "garden bed id");
  const { moves, expectedPositions } = parseBody(moveBody, req.body, "Invalid planting moves");
  res.json(pageOf(await movePlantings(userId, gardenBedId, moves, expectedPositions), null));
});

// Units already used for planting quantities, to suggest when adding a planting to this bed.
router.get("/garden-beds/:gardenBedId/units", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  res.json(await listUnits(userId, parseId(req.params.gardenBedId, "garden bed id")));
});

router.get("/plantings/:plantingId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  res.json(await getPlanting(userId, parseId(req.params.plantingId, "planting id")));
});

router.patch("/plantings/:plantingId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const plantingId = parseId(req.params.plantingId, "planting id");
  const body = parseBody(updatePlantingBody, req.body, "Invalid planting update");
  res.json(await updatePlanting(userId, plantingId, body));
});

router.delete("/plantings/:plantingId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  await deletePlanting(userId, parseId(req.params.plantingId, "planting id"));
  res.status(204).end();
});

export default router;
