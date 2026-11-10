import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeCursor } from "../../src/lib/pagination.js";
import { errorHandler } from "../../src/middleware/errorHandler.js";

const services = vi.hoisted(() => ({
  createObservation: vi.fn(),
  listObservations: vi.fn(),
  getObservation: vi.fn(),
}));

vi.mock("../../src/services/growthObservationService.js", () => services);

import growthObservationsRouter from "../../src/routes/growthObservations.js";

const PLANTING = "55555555-5555-4555-8555-555555555555";
const OBSERVATION = "88888888-8888-4888-8888-888888888888";
const OBSERVED_AT = "2026-04-14T09:30:00.000Z";
const HEIGHT = { metricName: "height", value: "18", unit: "cm" };
const VALID = { observedAt: OBSERVED_AT, measurements: [HEIGHT] };

function makeApp(userId?: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (userId) (req as unknown as { user: { id: string } }).user = { id: userId };
    next();
  });
  app.use("/api/v1", growthObservationsRouter);
  app.use(errorHandler);
  return app;
}

function post(body: object) {
  return request(makeApp("u1")).post(`/api/v1/plantings/${PLANTING}/observations`).send(body);
}

beforeEach(() => {
  for (const service of Object.values(services)) service.mockReset();
});

describe("authentication", () => {
  it.each([
    ["get", `/api/v1/plantings/${PLANTING}/observations`],
    ["post", `/api/v1/plantings/${PLANTING}/observations`],
    ["get", `/api/v1/observations/${OBSERVATION}`],
  ] as const)("%s %s needs a signed-in user", async (method, path) => {
    const res = await request(makeApp())[method](path).send(VALID);

    expect(res.status).toBe(401);
    for (const service of Object.values(services)) expect(service).not.toHaveBeenCalled();
  });
});

describe("invalid ids", () => {
  it.each([
    ["get", "/api/v1/plantings/nope/observations", "Invalid planting id"],
    ["post", "/api/v1/plantings/nope/observations", "Invalid planting id"],
    ["get", "/api/v1/observations/nope", "Invalid observation id"],
  ] as const)("%s %s is a 400", async (method, path, message) => {
    const res = await request(makeApp("u1"))[method](path).send(VALID);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: message });
    for (const service of Object.values(services)) expect(service).not.toHaveBeenCalled();
  });
});

describe("GET /plantings/:plantingId/observations", () => {
  it("returns a page, with an opaque cursor for the next one", async () => {
    const next = { createdAt: "2026-04-14 09:30:00+00", id: OBSERVATION };
    services.listObservations.mockResolvedValue({ items: [{ id: OBSERVATION }], next });

    const res = await request(makeApp("u1")).get(`/api/v1/plantings/${PLANTING}/observations`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [{ id: OBSERVATION }], nextCursor: encodeCursor(next) });
    expect(services.listObservations).toHaveBeenCalledWith("u1", PLANTING, {
      limit: 20,
      after: undefined,
    });
  });

  it("passes a limit and cursor through", async () => {
    services.listObservations.mockResolvedValue({ items: [], next: null });
    const cursor = { createdAt: "2026-04-14 09:30:00+00", id: OBSERVATION };

    const res = await request(makeApp("u1")).get(
      `/api/v1/plantings/${PLANTING}/observations?limit=5&cursor=${encodeCursor(cursor)}`,
    );

    expect(res.status).toBe(200);
    expect(res.body.nextCursor).toBeNull();
    expect(services.listObservations).toHaveBeenCalledWith("u1", PLANTING, {
      limit: 5,
      after: cursor,
    });
  });

  it.each([["limit=0"], ["limit=101"], ["cursor=nope"]])("rejects %s", async (query) => {
    const res = await request(makeApp("u1")).get(
      `/api/v1/plantings/${PLANTING}/observations?${query}`,
    );

    expect(res.status).toBe(400);
    expect(services.listObservations).not.toHaveBeenCalled();
  });
});

describe("GET /observations/:observationId", () => {
  it("returns the observation", async () => {
    services.getObservation.mockResolvedValue({ id: OBSERVATION, measurements: [] });

    const res = await request(makeApp("u1")).get(`/api/v1/observations/${OBSERVATION}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: OBSERVATION, measurements: [] });
    expect(services.getObservation).toHaveBeenCalledWith("u1", OBSERVATION);
  });

  it("passes on the service's 404", async () => {
    services.getObservation.mockRejectedValue(
      Object.assign(new Error("Observation not found."), { status: 404 }),
    );

    const res = await request(makeApp("u1")).get(`/api/v1/observations/${OBSERVATION}`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Observation not found." });
  });
});

describe("POST /plantings/:plantingId/observations", () => {
  it("records the observation from trimmed values", async () => {
    services.createObservation.mockResolvedValue({ id: OBSERVATION });

    const res = await post({
      observedAt: OBSERVED_AT,
      notes: "  Healthy growth ",
      measurements: [{ metricName: " height ", value: " 18 ", unit: " cm " }],
    });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: OBSERVATION });
    expect(services.createObservation).toHaveBeenCalledWith("u1", PLANTING, {
      observedAt: OBSERVED_AT,
      notes: "Healthy growth",
      measurements: [HEIGHT],
    });
  });

  it("accepts a note-only observation, with no measurements", async () => {
    services.createObservation.mockResolvedValue({});

    const res = await post({ observedAt: OBSERVED_AT, notes: "First true leaves" });

    expect(res.status).toBe(201);
    expect(services.createObservation).toHaveBeenCalledWith("u1", PLANTING, {
      observedAt: OBSERVED_AT,
      notes: "First true leaves",
      measurements: [],
    });
  });

  it("accepts measurements with no notes, and stores empty notes as nothing", async () => {
    services.createObservation.mockResolvedValue({});

    const res = await post({ ...VALID, notes: "   " });

    expect(res.status).toBe(201);
    expect(services.createObservation).toHaveBeenCalledWith("u1", PLANTING, {
      ...VALID,
      notes: null,
    });
  });

  it("accepts standard units, custom units, counts, decimals and zero", async () => {
    services.createObservation.mockResolvedValue({});
    const measurements = [
      { metricName: "height", value: "18", unit: "cm" },
      { metricName: "stem_width", value: "4.25", unit: "mm" },
      { metricName: "leaf_count", value: "11", unit: "count" },
      { metricName: "flowers", value: "0", unit: "blossoms" },
      { metricName: "Fruit", value: "3", unit: "Count" },
    ];

    const res = await post({ observedAt: OBSERVED_AT, measurements });

    expect(res.status).toBe(201);
    expect(services.createObservation).toHaveBeenCalledWith("u1", PLANTING, {
      observedAt: OBSERVED_AT,
      measurements,
    });
  });

  it("accepts a date-time with an offset", async () => {
    services.createObservation.mockResolvedValue({});

    const res = await post({ ...VALID, observedAt: "2026-04-14T09:30:00+02:00" });

    expect(res.status).toBe(201);
  });

  it("accepts the longest values allowed, and the most measurements", async () => {
    services.createObservation.mockResolvedValue({});
    const measurements = Array.from({ length: 20 }, (_, index) => ({
      metricName: `${"m".repeat(97)}${String(index).padStart(3, "0")}`,
      value: "1".repeat(20),
      unit: "u".repeat(50),
    }));

    const res = await post({ observedAt: OBSERVED_AT, notes: "n".repeat(2000), measurements });

    expect(res.status).toBe(201);
  });

  it.each([
    ["a missing date", { observedAt: undefined }, "observedAt"],
    ["a date without a time", { observedAt: "2026-04-14" }, "observedAt"],
    ["a date-time without an offset", { observedAt: "2026-04-14T09:30:00" }, "observedAt"],
    ["a date that isn't one", { observedAt: "yesterday" }, "observedAt"],
    ["notes over 2000 characters", { notes: "a".repeat(2001) }, "notes"],
    ["measurements that aren't a list", { measurements: HEIGHT }, "measurements"],
    ["more than 20 measurements", { measurements: Array(21).fill(HEIGHT) }, "measurements"],
    ["an unknown field", { recordedByUserId: "someone-else" }, "recordedByUserId"],
  ])("rejects %s", async (_label, change, field) => {
    const res = await post({ ...VALID, ...change });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("Invalid observation details");
    expect(res.body.error).toContain(field);
    expect(services.createObservation).not.toHaveBeenCalled();
  });

  it.each([
    ["a missing metric name", { metricName: undefined }, "metricName"],
    ["a blank metric name", { metricName: "  " }, "metricName"],
    ["a metric name over 100 characters", { metricName: "a".repeat(101) }, "metricName"],
    ["a missing value", { value: undefined }, "value"],
    ["a negative value", { value: "-1" }, "value"],
    ["a value that isn't a number", { value: "tall" }, "value"],
    ["a value sent as a number", { value: 18 }, "value"],
    ["a value over 20 characters", { value: "1".repeat(21) }, "value"],
    ["a missing unit", { unit: undefined }, "unit"],
    ["a blank unit", { unit: " " }, "unit"],
    ["a unit over 50 characters", { unit: "a".repeat(51) }, "unit"],
    ["a count that isn't whole", { unit: "count", value: "2.5" }, "value"],
  ])("rejects a measurement with %s", async (_label, change, field) => {
    const res = await post({ observedAt: OBSERVED_AT, measurements: [{ ...HEIGHT, ...change }] });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain(`measurements.0.${field}`);
    expect(services.createObservation).not.toHaveBeenCalled();
  });

  it("rejects a measurement with an unknown field", async () => {
    const res = await post({ observedAt: OBSERVED_AT, measurements: [{ ...HEIGHT, note: "x" }] });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("measurements.0");
    expect(res.body.error).toContain('"note"');
    expect(services.createObservation).not.toHaveBeenCalled();
  });

  it("rejects an observation with neither notes nor measurements", async () => {
    const res = await post({ observedAt: OBSERVED_AT, notes: "", measurements: [] });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("Add notes or at least one measurement");
    expect(services.createObservation).not.toHaveBeenCalled();
  });

  it("rejects the same metric twice, whatever its case", async () => {
    const res = await post({
      observedAt: OBSERVED_AT,
      measurements: [HEIGHT, { metricName: "Height", value: "7", unit: "in" }],
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("measurements.1.metricName");
    expect(res.body.error).toContain("Each metric can be recorded once per observation");
    expect(services.createObservation).not.toHaveBeenCalled();
  });

  it("passes on the service's refusal", async () => {
    services.createObservation.mockRejectedValue(
      Object.assign(new Error("You do not have permission."), { status: 403 }),
    );

    const res = await post(VALID);

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "You do not have permission." });
  });
});
