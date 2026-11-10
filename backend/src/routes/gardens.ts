import { Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import {
  descriptionField,
  gridPositionField,
  gridSizeField,
  nameField,
} from "../lib/fieldRules.js";
import { pageOf, parseBody, parseId, parsePage } from "../lib/requestInput.js";
import { requireSomeField } from "../lib/validation.js";
import { createGardenBed, listGardenBeds } from "../services/gardenBedService.js";
import {
  createGarden,
  deleteGarden,
  getGarden,
  listGardens,
  updateGarden,
} from "../services/gardenService.js";

// Gardens, and the beds inside them. Mounted at /api/v1/gardens. Who can reach a garden is in
// organizationAccess.ts, under /gardens/:gardenId/permissions.

// A garden is personal unless an organization is given.
const createGardenBody = z.strictObject({
  name: nameField,
  description: descriptionField.optional(),
  organizationId: z.uuid().optional(),
  isPublic: z.boolean().optional(),
  gridRows: gridSizeField,
  gridColumns: gridSizeField,
});

// Every field is optional, but at least one must be sent. null clears the description. A garden
// can't change owner.
const updateGardenBody = requireSomeField(
  z.strictObject({
    name: nameField.optional(),
    description: descriptionField.nullable().optional(),
    isPublic: z.boolean().optional(),
    gridRows: gridSizeField.optional(),
    gridColumns: gridSizeField.optional(),
  }),
);

// The garden list can be narrowed to one organization. Paging options are read separately.
const gardenListFilter = z.object({ organizationId: z.uuid().optional() });

// Every bed sits in a cell of its garden's grid, so the row and column are required.
const createGardenBedBody = z.strictObject({
  name: nameField,
  description: descriptionField.optional(),
  gridRow: gridPositionField,
  gridColumn: gridPositionField,
});

const router = Router();

router.post("/", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const body = parseBody(createGardenBody, req.body, "Invalid garden details");
  res.status(201).json(await createGarden(userId, body));
});

router.get("/", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const { organizationId } = parseBody(gardenListFilter, req.query, "Invalid garden filter");
  const paging = parsePage(req.query);
  const page = await listGardens(userId, organizationId ? { ...paging, organizationId } : paging);
  res.json(pageOf(page.items, page.next));
});

router.get("/:gardenId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  res.json(await getGarden(userId, parseId(req.params.gardenId, "garden id")));
});

router.patch("/:gardenId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const gardenId = parseId(req.params.gardenId, "garden id");
  const body = parseBody(updateGardenBody, req.body, "Invalid garden update");
  res.json(await updateGarden(userId, gardenId, body));
});

router.delete("/:gardenId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  await deleteGarden(userId, parseId(req.params.gardenId, "garden id"));
  res.status(204).end();
});

router.post("/:gardenId/garden-beds", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const gardenId = parseId(req.params.gardenId, "garden id");
  const body = parseBody(createGardenBedBody, req.body, "Invalid garden bed details");
  res.status(201).json(await createGardenBed(userId, gardenId, body));
});

router.get("/:gardenId/garden-beds", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const gardenId = parseId(req.params.gardenId, "garden id");
  const page = await listGardenBeds(userId, gardenId, parsePage(req.query));
  res.json(pageOf(page.items, page.next));
});

export default router;
