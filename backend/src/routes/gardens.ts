import { Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { descriptionField, nameField } from "../lib/fieldRules.js";
import { pageOf, parseBody, parseId, parsePage } from "../lib/requestInput.js";
import { createGardenBed, listGardenBeds } from "../services/gardenBedService.js";
import { createGarden, getGarden, listGardens } from "../services/gardenService.js";

// Gardens, and the beds inside them. Mounted at /api/v1/gardens. Who can reach a garden is in
// organizationAccess.ts, under /gardens/:gardenId/permissions.

// A garden is personal unless an organization is given.
const createGardenBody = z.strictObject({
  name: nameField,
  description: descriptionField.optional(),
  organizationId: z.uuid().optional(),
});

// The garden list can be narrowed to one organization. Paging options are read separately.
const gardenListFilter = z.object({ organizationId: z.uuid().optional() });

const createGardenBedBody = z.strictObject({
  name: nameField,
  description: descriptionField.optional(),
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
