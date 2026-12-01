import { Router } from "express";
import { z } from "zod";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { nameField, unitField } from "../lib/fieldRules.js";
import { pageOf, parseBody, parseId, parsePage } from "../lib/requestInput.js";
import { requireSomeField } from "../lib/validation.js";
import {
  changeActivity,
  createActivity,
  deleteActivity,
  getActivity,
  getActivityParticipation,
  listActivitiesOfClassroom,
} from "../services/classroomActivityService.js";

// Activities a class's educators set its students, and who has submitted them. Mounted at /api/v1.
// See docs/api.md, Classroom activities.

export const MAX_REQUIREMENTS = 10;
export const MAX_MINIMUM_COUNT = 50;

const instructionsField = z.string().trim().min(1).max(4000);
const requirementInstructionsField = z.string().trim().min(1).max(500);
const minimumCountField = z.int().min(1).max(MAX_MINIMUM_COUNT).default(1);

// The evidence a student must submit. A measurement names what is measured, and may name the unit
// it's expected in. Observations and photos are only counted.
const requirementBody = z.discriminatedUnion("requirementType", [
  z.strictObject({
    requirementType: z.literal("observation"),
    minimumCount: minimumCountField,
    instructions: requirementInstructionsField.optional(),
  }),
  z.strictObject({
    requirementType: z.literal("photo"),
    minimumCount: minimumCountField,
    instructions: requirementInstructionsField.optional(),
  }),
  z.strictObject({
    requirementType: z.literal("measurement"),
    metricName: z.string().trim().min(1).max(100),
    expectedUnit: unitField.optional(),
    minimumCount: minimumCountField,
    instructions: requirementInstructionsField.optional(),
  }),
]);

const REPEATED = {
  measurement: "This measurement is already required",
  observation: "There is already an observation requirement",
  photo: "There is already a photo requirement",
} as const;

// One requirement of each kind, and one per metric for measurements, so a student never meets the
// same requirement twice. Metrics are compared ignoring case.
const requirementsField = z
  .array(requirementBody)
  .max(MAX_REQUIREMENTS)
  .superRefine((requirements, ctx) => {
    const seen = new Set<string>();
    requirements.forEach((requirement, index) => {
      const key =
        requirement.requirementType === "measurement"
          ? `measurement:${requirement.metricName.toLocaleLowerCase()}`
          : requirement.requirementType;
      if (seen.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: [index],
          message: REPEATED[requirement.requirementType],
        });
      }
      seen.add(key);
    });
  });

// The garden, bed, or planting the activity is about, or null for none.
const linkField = z
  .strictObject({ kind: z.enum(["garden", "bed", "planting"]), id: z.uuid() })
  .nullable();

const dueAtField = z.iso.datetime({ offset: true });

const createActivityBody = z.strictObject({
  title: nameField,
  instructions: instructionsField,
  dueAt: dueAtField,
  link: linkField.optional(),
  requirements: requirementsField.default([]),
  status: z.enum(["draft", "published"]).optional(),
});

// Every field is optional, but at least one must be sent. requirements replaces the whole list.
const updateActivityBody = requireSomeField(
  z.strictObject({
    title: nameField.optional(),
    instructions: instructionsField.optional(),
    dueAt: dueAtField.optional(),
    link: linkField.optional(),
    requirements: requirementsField.optional(),
    status: z.enum(["draft", "published", "closed", "archived"]).optional(),
  }),
);

const activityListFilter = z.object({
  when: z.enum(["upcoming", "overdue", "past", "archived"]).default("upcoming"),
});

const router = Router();

router.post("/classrooms/:classroomId/activities", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const classroomId = parseId(req.params.classroomId, "classroom id");
  const body = parseBody(createActivityBody, req.body, "Invalid activity details");
  res.status(201).json(await createActivity(userId, classroomId, body));
});

router.get("/classrooms/:classroomId/activities", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const classroomId = parseId(req.params.classroomId, "classroom id");
  const { when } = parseBody(activityListFilter, req.query, "Invalid activity filter");
  const page = await listActivitiesOfClassroom(userId, classroomId, {
    when,
    ...parsePage(req.query),
  });
  res.json(pageOf(page.items, page.next));
});

router.get("/activities/:activityId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const activityId = parseId(req.params.activityId, "activity id");
  res.json(await getActivity(userId, activityId));
});

router.patch("/activities/:activityId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const activityId = parseId(req.params.activityId, "activity id");
  const body = parseBody(updateActivityBody, req.body, "Invalid activity details");
  res.json(await changeActivity(userId, activityId, body));
});

router.delete("/activities/:activityId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const activityId = parseId(req.params.activityId, "activity id");
  await deleteActivity(userId, activityId);
  res.status(204).end();
});

router.get("/activities/:activityId/participation", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const activityId = parseId(req.params.activityId, "activity id");
  res.set("Cache-Control", "no-store");
  res.json(await getActivityParticipation(userId, activityId));
});

export default router;
