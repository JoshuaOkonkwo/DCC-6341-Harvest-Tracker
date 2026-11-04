import { Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { descriptionField, gridPositionField, nameField } from "../lib/fieldRules.js";
import { parseBody, parseId } from "../lib/requestInput.js";
import { requireSomeField } from "../lib/validation.js";
import {
  deleteGardenBed,
  getGardenBed,
  getGardenBedByQrIdentifier,
  updateGardenBed,
} from "../services/gardenBedService.js";

// One garden bed by id. Mounted at /api/v1/garden-beds. A bed is created and listed through its
// garden, in gardens.ts.

// Every field is optional, but at least one must be sent. null clears the description. The row and
// column move the bed to another cell, so they are given together. A bed always has a cell, so
// neither can be null.
const updateGardenBedBody = requireSomeField(
  z
    .strictObject({
      name: nameField.optional(),
      description: descriptionField.nullable().optional(),
      gridRow: gridPositionField.optional(),
      gridColumn: gridPositionField.optional(),
    })
    .refine((body) => (body.gridRow === undefined) === (body.gridColumn === undefined), {
      message: "Give both gridRow and gridColumn, or neither",
    }),
);

const router = Router();

router.get("/qr/:qrIdentifier", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  res.json(await getGardenBedByQrIdentifier(userId, parseId(req.params.qrIdentifier, "QR code")));
});

router.get("/:gardenBedId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  res.json(await getGardenBed(userId, parseId(req.params.gardenBedId, "garden bed id")));
});

router.patch("/:gardenBedId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const gardenBedId = parseId(req.params.gardenBedId, "garden bed id");
  const body = parseBody(updateGardenBedBody, req.body, "Invalid garden bed update");
  res.json(await updateGardenBed(userId, gardenBedId, body));
});

router.delete("/:gardenBedId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  await deleteGardenBed(userId, parseId(req.params.gardenBedId, "garden bed id"));
  res.status(204).end();
});

export default router;
