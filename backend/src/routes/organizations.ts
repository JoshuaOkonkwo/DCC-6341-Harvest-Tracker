import { Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { organizationColorField } from "../lib/fieldRules.js";
import { config } from "../config.js";
import { pageOf, parseBody, parseId, parsePage, timeZoneQuery } from "../lib/requestInput.js";
import { requireSomeField, validationError } from "../lib/validation.js";
import {
  createOrganization,
  getOrganization,
  listOrganizations,
  updateOrganization,
} from "../services/organizationService.js";
import { getOrganizationMonth } from "../services/organizationMonthService.js";
import {
  removePicture,
  setPicture,
  startPictureUpload,
  type OrganizationPicture,
} from "../services/organizationPictureService.js";

// member_limit is a Postgres integer, so anything larger would fail in the database instead.
const MAX_MEMBER_LIMIT = 2147483647;

// Organization names are shorter than garden and bed names, because they head the organization's
// page and its card in lists.
const organizationName = z.string().trim().min(1).max(75);

const createOrganizationBody = z.strictObject({
  name: organizationName,
  organizationType: z.enum(["standard", "educational"]),
  description: z.string().trim().max(500).optional(),
  isPublic: z.boolean().optional(),
  memberLimit: z.number().int().positive().max(MAX_MEMBER_LIMIT).optional(),
});

const organizationIdParam = z.uuid();

// Every field is optional, but at least one must be sent. null clears the description
// and removes the member limit.
const updateOrganizationBody = requireSomeField(
  z.strictObject({
    name: organizationName.optional(),
    description: z.string().trim().max(500).nullable().optional(),
    isPublic: z.boolean().optional(),
    memberLimit: z.number().int().positive().max(MAX_MEMBER_LIMIT).nullable().optional(),
    organizationType: z.enum(["standard", "educational"]).optional(),
    color: organizationColorField.nullable().optional(),
  }),
);

// A banner or logo file, before it's uploaded. Like a planting photo's.
const startPictureUploadBody = z.strictObject({
  filename: z.string().trim().min(1).max(255),
  mediaType: z.enum(["image/jpeg", "image/png"]),
  byteSize: z.number().int().positive().max(config.PHOTO_MAX_BYTES),
});

const setPictureBody = z.strictObject({ storedFileId: z.uuid() });

const router = Router();

router.post("/", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const parsed = createOrganizationBody.safeParse(req.body);
  if (!parsed.success) {
    throw validationError("Invalid organization details", parsed.error);
  }
  const organization = await createOrganization(userId, parsed.data);
  res.status(201).json(organization);
});

// The organizations the caller is an active member of, with their role in each.
router.get("/", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const page = await listOrganizations(userId, parsePage(req.query));
  res.json(pageOf(page.items, page.next));
});

router.get("/:organizationId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const organizationId = parseId(req.params.organizationId, "organization id");
  res.json(await getOrganization(userId, organizationId));
});

// Counts of what its gardens recorded this calendar month, for the strip on its page.
router.get("/:organizationId/this-month", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const userId = getAuthenticatedUserId(req);
  const organizationId = parseId(req.params.organizationId, "organization id");
  const { timeZone } = parseBody(timeZoneQuery, req.query, "Invalid time zone");
  res.json(await getOrganizationMonth(userId, organizationId, timeZone));
});

router.patch("/:organizationId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const organizationId = organizationIdParam.safeParse(req.params.organizationId);
  if (!organizationId.success) {
    throw Object.assign(new Error("Invalid organization id"), { status: 400 });
  }
  const body = updateOrganizationBody.safeParse(req.body);
  if (!body.success) {
    throw validationError("Invalid organization update", body.error);
  }
  const updated = await updateOrganization(userId, organizationId.data, body.data);
  res.json(updated);
});

// Uploading a banner or logo: ask for a link, send the file to Storage, then set it (see "File
// interface" in docs/api.md).
router.post("/:organizationId/picture-uploads", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const organizationId = parseId(req.params.organizationId, "organization id");
  const body = parseBody(startPictureUploadBody, req.body, "Invalid picture details");
  res.status(201).json(await startPictureUpload(userId, organizationId, body));
});

for (const picture of ["banner", "logo"] as const satisfies OrganizationPicture[]) {
  router.put(`/:organizationId/${picture}`, async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const organizationId = parseId(req.params.organizationId, "organization id");
    const { storedFileId } = parseBody(setPictureBody, req.body, `Invalid ${picture}`);
    res.json(await setPicture(userId, organizationId, picture, storedFileId));
  });

  router.delete(`/:organizationId/${picture}`, async (req, res) => {
    const userId = getAuthenticatedUserId(req);
    const organizationId = parseId(req.params.organizationId, "organization id");
    res.json(await removePicture(userId, organizationId, picture));
  });
}

export default router;
