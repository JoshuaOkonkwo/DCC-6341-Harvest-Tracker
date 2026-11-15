import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../../src/middleware/errorHandler.js";

const services = vi.hoisted(() => ({
  listMilestones: vi.fn(),
  markStage: vi.fn(),
  unmarkMilestone: vi.fn(),
  recordMilestoneViews: vi.fn(),
}));

vi.mock("../../src/services/milestoneService.js", () => services);

import milestonesRouter from "../../src/routes/milestones.js";

const PLANTING = "55555555-5555-4555-8555-555555555555";
const MILESTONE = "77777777-7777-4777-8777-777777777777";
const VALID = { stage: "true_leaves", reachedAt: "2026-04-02T15:00:00.000Z" };

function makeApp(userId?: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (userId) (req as unknown as { user: { id: string } }).user = { id: userId };
    next();
  });
  app.use("/api/v1", milestonesRouter);
  app.use(errorHandler);
  return app;
}

function mark(body: object) {
  return request(makeApp("u1")).post(`/api/v1/plantings/${PLANTING}/milestones`).send(body);
}

beforeEach(() => {
  for (const service of Object.values(services)) service.mockReset();
});

describe("authentication and ids", () => {
  it.each([
    ["get", `/api/v1/plantings/${PLANTING}/milestones`],
    ["post", `/api/v1/plantings/${PLANTING}/milestones`],
    ["delete", `/api/v1/milestones/${MILESTONE}`],
    ["post", `/api/v1/plantings/${PLANTING}/milestone-views`],
  ] as const)("%s %s needs a signed-in user", async (method, path) => {
    const res = await request(makeApp())[method](path).send(VALID);

    expect(res.status).toBe(401);
    for (const service of Object.values(services)) expect(service).not.toHaveBeenCalled();
  });

  it.each([
    ["get", "/api/v1/plantings/nope/milestones", "Invalid planting id"],
    ["post", "/api/v1/plantings/nope/milestones", "Invalid planting id"],
    ["delete", "/api/v1/milestones/nope", "Invalid milestone id"],
    ["post", "/api/v1/plantings/nope/milestone-views", "Invalid planting id"],
  ] as const)("%s %s is a 400", async (method, path, message) => {
    const res = await request(makeApp("u1"))[method](path).send(VALID);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: message });
    for (const service of Object.values(services)) expect(service).not.toHaveBeenCalled();
  });
});

describe("GET /plantings/:plantingId/milestones", () => {
  it("returns the planting's stages", async () => {
    const answer = { stages: [], celebrate: null };
    services.listMilestones.mockResolvedValue(answer);

    const res = await request(makeApp("u1")).get(`/api/v1/plantings/${PLANTING}/milestones`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(answer);
    expect(services.listMilestones).toHaveBeenCalledWith("u1", PLANTING);
  });
});

describe("POST /plantings/:plantingId/milestones", () => {
  it("marks the stage", async () => {
    services.markStage.mockResolvedValue({ id: MILESTONE, stage: "true_leaves" });

    const res = await mark(VALID);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: MILESTONE, stage: "true_leaves" });
    expect(services.markStage).toHaveBeenCalledWith("u1", PLANTING, VALID);
  });

  it("passes any stage on, so the service can say how an automatic one is reached", async () => {
    services.markStage.mockResolvedValue({});

    await mark({ ...VALID, stage: "first_harvest" });

    expect(services.markStage).toHaveBeenCalledWith("u1", PLANTING, {
      ...VALID,
      stage: "first_harvest",
    });
  });

  it("accepts a date-time with an offset", async () => {
    services.markStage.mockResolvedValue({});

    const res = await mark({ ...VALID, reachedAt: "2026-04-02T15:00:00+02:00" });

    expect(res.status).toBe(201);
  });

  it.each([
    ["a missing stage", { stage: undefined }, "stage"],
    ["an unknown stage", { stage: "budding" }, "stage"],
    ["a missing date", { reachedAt: undefined }, "reachedAt"],
    ["a date without a time", { reachedAt: "2026-04-02" }, "reachedAt"],
    ["a date-time without an offset", { reachedAt: "2026-04-02T15:00:00" }, "reachedAt"],
    ["an unknown field", { notes: "Hi" }, "notes"],
  ])("rejects %s", async (_label, change, field) => {
    const res = await mark({ ...VALID, ...change });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("Invalid milestone details");
    expect(res.body.error).toContain(field);
    expect(services.markStage).not.toHaveBeenCalled();
  });

  it("passes on the service's refusal", async () => {
    services.markStage.mockRejectedValue(
      Object.assign(new Error("This planting already reached True leaves."), { status: 409 }),
    );

    const res = await mark(VALID);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "This planting already reached True leaves." });
  });
});

describe("DELETE /milestones/:milestoneId", () => {
  it("unmarks the stage", async () => {
    services.unmarkMilestone.mockResolvedValue(undefined);

    const res = await request(makeApp("u1")).delete(`/api/v1/milestones/${MILESTONE}`);

    expect(res.status).toBe(204);
    expect(services.unmarkMilestone).toHaveBeenCalledWith("u1", MILESTONE);
  });

  it("passes on the service's 404", async () => {
    services.unmarkMilestone.mockRejectedValue(
      Object.assign(new Error("Milestone not found."), { status: 404 }),
    );

    const res = await request(makeApp("u1")).delete(`/api/v1/milestones/${MILESTONE}`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Milestone not found." });
  });
});

describe("POST /plantings/:plantingId/milestone-views", () => {
  it("records the views, with no body", async () => {
    services.recordMilestoneViews.mockResolvedValue(undefined);

    const res = await request(makeApp("u1")).post(`/api/v1/plantings/${PLANTING}/milestone-views`);

    expect(res.status).toBe(204);
    expect(services.recordMilestoneViews).toHaveBeenCalledWith("u1", PLANTING);
  });
});
