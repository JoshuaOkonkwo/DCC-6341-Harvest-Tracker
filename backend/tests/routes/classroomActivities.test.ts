import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeCursor } from "../../src/lib/pagination.js";
import { errorHandler } from "../../src/middleware/errorHandler.js";

const services = vi.hoisted(() => ({
  createActivity: vi.fn(),
  listActivitiesOfClassroom: vi.fn(),
  getActivity: vi.fn(),
  changeActivity: vi.fn(),
  deleteActivity: vi.fn(),
  getActivityParticipation: vi.fn(),
}));

vi.mock("../../src/services/classroomActivityService.js", () => services);

import activitiesRouter from "../../src/routes/classroomActivities.js";

const CLASS = "22222222-2222-4222-8222-222222222222";
const ACTIVITY = "33333333-3333-4333-8333-333333333333";
const BED = "44444444-4444-4444-8444-444444444444";
const DUE = "2026-12-04T15:00:00.000Z";

// Fakes what the real auth middleware does: set req.user.
function makeApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as unknown as { user: { id: string } }).user = { id: "u1" };
    next();
  });
  app.use("/api/v1", activitiesRouter);
  app.use(errorHandler);
  return app;
}

beforeEach(() => {
  for (const service of Object.values(services)) service.mockReset();
});

const minimal = { title: "Measure the tomatoes", instructions: "Measure each plant.", dueAt: DUE };

describe("POST /classrooms/:classroomId/activities", () => {
  it("creates an activity with trimmed details, its link, and its requirements", async () => {
    services.createActivity.mockResolvedValue({ id: ACTIVITY });

    const res = await request(makeApp())
      .post(`/api/v1/classrooms/${CLASS}/activities`)
      .send({
        title: "  Measure the tomatoes ",
        instructions: " Measure each plant. ",
        dueAt: DUE,
        link: { kind: "bed", id: BED },
        requirements: [
          { requirementType: "measurement", metricName: " height ", expectedUnit: "cm" },
          { requirementType: "photo", minimumCount: 2, instructions: "One from above" },
        ],
        status: "published",
      });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: ACTIVITY });
    expect(services.createActivity).toHaveBeenCalledWith("u1", CLASS, {
      title: "Measure the tomatoes",
      instructions: "Measure each plant.",
      dueAt: DUE,
      link: { kind: "bed", id: BED },
      requirements: [
        {
          requirementType: "measurement",
          metricName: "height",
          expectedUnit: "cm",
          minimumCount: 1,
        },
        { requirementType: "photo", minimumCount: 2, instructions: "One from above" },
      ],
      status: "published",
    });
  });

  it("starts with no requirements when none are sent", async () => {
    services.createActivity.mockResolvedValue({ id: ACTIVITY });

    await request(makeApp()).post(`/api/v1/classrooms/${CLASS}/activities`).send(minimal);

    expect(services.createActivity.mock.calls[0]?.[2]).toMatchObject({ requirements: [] });
  });

  it.each([
    ["no title", { instructions: "x", dueAt: DUE }],
    ["a blank title", { ...minimal, title: "  " }],
    ["a title over 100 characters", { ...minimal, title: "x".repeat(101) }],
    ["no instructions", { title: "A", dueAt: DUE }],
    ["instructions over 4000 characters", { ...minimal, instructions: "x".repeat(4001) }],
    ["no due date", { title: "A", instructions: "x" }],
    ["a due date without a time zone", { ...minimal, dueAt: "2026-12-04T15:00:00" }],
    ["a due date that isn't a date", { ...minimal, dueAt: "Friday" }],
    ["an unknown link kind", { ...minimal, link: { kind: "photo", id: BED } }],
    ["a link id that isn't a uuid", { ...minimal, link: { kind: "bed", id: "bed-a" } }],
    ["a status other than draft or published", { ...minimal, status: "closed" }],
    ["an unknown field", { ...minimal, assignedTo: [] }],
    [
      "an unsupported requirement",
      { ...minimal, requirements: [{ requirementType: "harvest_dance" }] },
    ],
    [
      "a measurement without a metric",
      { ...minimal, requirements: [{ requirementType: "measurement" }] },
    ],
    [
      "a unit on an observation",
      { ...minimal, requirements: [{ requirementType: "observation", expectedUnit: "cm" }] },
    ],
    [
      "a minimum of 0",
      { ...minimal, requirements: [{ requirementType: "photo", minimumCount: 0 }] },
    ],
    [
      "a minimum that isn't whole",
      { ...minimal, requirements: [{ requirementType: "photo", minimumCount: 1.5 }] },
    ],
    [
      "a minimum over 50",
      { ...minimal, requirements: [{ requirementType: "photo", minimumCount: 51 }] },
    ],
    [
      "two photo requirements",
      {
        ...minimal,
        requirements: [{ requirementType: "photo" }, { requirementType: "photo", minimumCount: 2 }],
      },
    ],
    [
      "the same measurement twice, in different cases",
      {
        ...minimal,
        requirements: [
          { requirementType: "measurement", metricName: "Height" },
          { requirementType: "measurement", metricName: "height", expectedUnit: "in" },
        ],
      },
    ],
    [
      "more than 10 requirements",
      {
        ...minimal,
        requirements: Array.from({ length: 11 }, (_, i) => ({
          requirementType: "measurement",
          metricName: `metric ${i}`,
        })),
      },
    ],
  ])("refuses %s", async (_case, body) => {
    const res = await request(makeApp()).post(`/api/v1/classrooms/${CLASS}/activities`).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/^Invalid activity details/);
    expect(services.createActivity).not.toHaveBeenCalled();
  });

  it("names the repeated requirement", async () => {
    const res = await request(makeApp())
      .post(`/api/v1/classrooms/${CLASS}/activities`)
      .send({
        ...minimal,
        requirements: [{ requirementType: "observation" }, { requirementType: "observation" }],
      });

    expect(res.body.error).toBe(
      "Invalid activity details: requirements.1: There is already an observation requirement",
    );
  });

  it("refuses a classroom id that isn't a uuid", async () => {
    const res = await request(makeApp()).post("/api/v1/classrooms/nope/activities").send(minimal);

    expect(res.status).toBe(400);
  });
});

describe("GET /classrooms/:classroomId/activities", () => {
  it("lists current activities by default, and passes paging on", async () => {
    const after = { createdAt: "2026-12-04 15:00:00+00", id: ACTIVITY };
    services.listActivitiesOfClassroom.mockResolvedValue({ items: [{ id: ACTIVITY }], next: null });

    const res = await request(makeApp())
      .get(`/api/v1/classrooms/${CLASS}/activities`)
      .query({ limit: "5", cursor: encodeCursor(after) });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [{ id: ACTIVITY }], nextCursor: null });
    expect(services.listActivitiesOfClassroom).toHaveBeenCalledWith("u1", CLASS, {
      when: "upcoming",
      limit: 5,
      after,
    });
  });

  it("takes the part of the list asked for, and gives a cursor for the next page", async () => {
    const next = { createdAt: "2026-12-04 15:00:00+00", id: ACTIVITY };
    services.listActivitiesOfClassroom.mockResolvedValue({ items: [], next });

    const res = await request(makeApp())
      .get(`/api/v1/classrooms/${CLASS}/activities`)
      .query({ when: "overdue" });

    expect(services.listActivitiesOfClassroom.mock.calls[0]?.[2]).toMatchObject({
      when: "overdue",
    });
    expect(res.body.nextCursor).toBe(encodeCursor(next));
  });

  it.each([
    ["an unknown part of the list", { when: "drafts" }],
    ["a limit over 100", { limit: "101" }],
    ["a cursor that isn't one", { cursor: "nope" }],
  ])("refuses %s", async (_case, query) => {
    const res = await request(makeApp()).get(`/api/v1/classrooms/${CLASS}/activities`).query(query);

    expect(res.status).toBe(400);
    expect(services.listActivitiesOfClassroom).not.toHaveBeenCalled();
  });
});

describe("GET /activities/:activityId", () => {
  it("returns the activity", async () => {
    services.getActivity.mockResolvedValue({ id: ACTIVITY });

    const res = await request(makeApp()).get(`/api/v1/activities/${ACTIVITY}`);

    expect(res.status).toBe(200);
    expect(services.getActivity).toHaveBeenCalledWith("u1", ACTIVITY);
  });

  it("refuses an id that isn't a uuid", async () => {
    const res = await request(makeApp()).get("/api/v1/activities/nope");

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Invalid activity id");
  });
});

describe("PATCH /activities/:activityId", () => {
  it("passes on the changes, including clearing the link and publishing", async () => {
    services.changeActivity.mockResolvedValue({ id: ACTIVITY });

    const res = await request(makeApp())
      .patch(`/api/v1/activities/${ACTIVITY}`)
      .send({
        link: null,
        status: "published",
        requirements: [{ requirementType: "observation" }],
      });

    expect(res.status).toBe(200);
    expect(services.changeActivity).toHaveBeenCalledWith("u1", ACTIVITY, {
      link: null,
      status: "published",
      requirements: [{ requirementType: "observation", minimumCount: 1 }],
    });
  });

  it.each(["closed", "archived", "draft"])("takes the %s status", async (status) => {
    services.changeActivity.mockResolvedValue({ id: ACTIVITY });

    const res = await request(makeApp()).patch(`/api/v1/activities/${ACTIVITY}`).send({ status });

    expect(res.status).toBe(200);
  });

  it.each([
    ["nothing to change", {}],
    ["an unknown status", { status: "deleted" }],
    ["a title of null", { title: null }],
    ["a due date of null", { dueAt: null }],
    ["requirements of null", { requirements: null }],
    ["an unknown field", { classroomId: CLASS }],
  ])("refuses %s", async (_case, body) => {
    const res = await request(makeApp()).patch(`/api/v1/activities/${ACTIVITY}`).send(body);

    expect(res.status).toBe(400);
    expect(services.changeActivity).not.toHaveBeenCalled();
  });
});

describe("DELETE /activities/:activityId", () => {
  it("answers 204", async () => {
    services.deleteActivity.mockResolvedValue(undefined);

    const res = await request(makeApp()).delete(`/api/v1/activities/${ACTIVITY}`);

    expect(res.status).toBe(204);
    expect(services.deleteActivity).toHaveBeenCalledWith("u1", ACTIVITY);
  });
});

describe("GET /activities/:activityId/participation", () => {
  it("returns participation and isn't cached", async () => {
    services.getActivityParticipation.mockResolvedValue({ activityId: ACTIVITY });

    const res = await request(makeApp()).get(`/api/v1/activities/${ACTIVITY}/participation`);

    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(services.getActivityParticipation).toHaveBeenCalledWith("u1", ACTIVITY);
  });

  it("passes service errors through", async () => {
    services.getActivityParticipation.mockRejectedValue(
      Object.assign(new Error("Activity not found."), { status: 404 }),
    );

    const res = await request(makeApp()).get(`/api/v1/activities/${ACTIVITY}/participation`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Activity not found." });
  });
});
