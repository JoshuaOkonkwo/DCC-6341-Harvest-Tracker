import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodeCursor } from "../../src/lib/pagination.js";
import { errorHandler } from "../../src/middleware/errorHandler.js";

const services = vi.hoisted(() => ({
  listPlantings: vi.fn(),
  createPlanting: vi.fn(),
  getPlanting: vi.fn(),
  updatePlanting: vi.fn(),
  deletePlanting: vi.fn(),
  listUnits: vi.fn(),
  movePlantings: vi.fn(),
}));

vi.mock("../../src/services/plantingService.js", () => ({ ...services, MAX_MOVES: 169 }));

import plantingsRouter from "../../src/routes/plantings.js";

const BED = "66666666-6666-4666-8666-666666666666";
const PLANTING = "55555555-5555-4555-8555-555555555555";
const VALID = {
  cropName: "Tomato",
  cropCategory: "fruiting",
  plantingMethod: "transplant",
  plantedAt: "2026-03-15T12:00:00.000Z",
  initialQuantity: "6",
  initialQuantityUnit: "plants",
  gridRow: 2,
  gridColumn: 3,
};

function makeApp(userId?: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (userId) (req as unknown as { user: { id: string } }).user = { id: userId };
    next();
  });
  app.use("/api/v1", plantingsRouter);
  app.use(errorHandler);
  return app;
}

beforeEach(() => {
  for (const service of Object.values(services)) service.mockReset();
});

describe("authentication", () => {
  it.each([
    ["get", `/api/v1/garden-beds/${BED}/plantings`],
    ["post", `/api/v1/garden-beds/${BED}/plantings`],
    ["get", `/api/v1/garden-beds/${BED}/units`],
    ["get", `/api/v1/plantings/${PLANTING}`],
    ["patch", `/api/v1/plantings/${PLANTING}`],
    ["delete", `/api/v1/plantings/${PLANTING}`],
  ] as const)("%s %s needs a signed-in user", async (method, path) => {
    const res = await request(makeApp())[method](path).send(VALID);

    expect(res.status).toBe(401);
    for (const service of Object.values(services)) expect(service).not.toHaveBeenCalled();
  });
});

describe("invalid ids", () => {
  it.each([
    ["get", "/api/v1/garden-beds/nope/plantings", "Invalid garden bed id"],
    ["post", "/api/v1/garden-beds/nope/plantings", "Invalid garden bed id"],
    ["get", "/api/v1/garden-beds/nope/units", "Invalid garden bed id"],
    ["get", "/api/v1/plantings/nope", "Invalid planting id"],
    ["patch", "/api/v1/plantings/nope", "Invalid planting id"],
    ["delete", "/api/v1/plantings/nope", "Invalid planting id"],
  ] as const)("%s %s is a 400", async (method, path, message) => {
    const res = await request(makeApp("u1"))[method](path).send(VALID);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: message });
  });
});

describe("GET /garden-beds/:gardenBedId/plantings", () => {
  it("returns a page, with an opaque cursor for the next one", async () => {
    const next = { createdAt: "2026-10-01 12:00:00.123456+00", id: PLANTING };
    services.listPlantings.mockResolvedValue({ items: [{ id: PLANTING }], next });

    const res = await request(makeApp("u1")).get(`/api/v1/garden-beds/${BED}/plantings`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [{ id: PLANTING }], nextCursor: encodeCursor(next) });
    expect(services.listPlantings).toHaveBeenCalledWith("u1", BED, {
      limit: 20,
      after: undefined,
    });
  });

  it("passes a limit and cursor through", async () => {
    services.listPlantings.mockResolvedValue({ items: [], next: null });
    const cursor = { createdAt: "2026-10-01 12:00:00+00", id: PLANTING };

    const res = await request(makeApp("u1")).get(
      `/api/v1/garden-beds/${BED}/plantings?limit=5&cursor=${encodeCursor(cursor)}`,
    );

    expect(res.status).toBe(200);
    expect(res.body.nextCursor).toBeNull();
    expect(services.listPlantings).toHaveBeenCalledWith("u1", BED, { limit: 5, after: cursor });
  });

  it("rejects a bad limit", async () => {
    const res = await request(makeApp("u1")).get(`/api/v1/garden-beds/${BED}/plantings?limit=0`);

    expect(res.status).toBe(400);
    expect(services.listPlantings).not.toHaveBeenCalled();
  });
});

describe("POST /garden-beds/:gardenBedId/plantings", () => {
  it("creates the planting from trimmed values", async () => {
    services.createPlanting.mockResolvedValue({ id: PLANTING, capabilities: ["view"] });

    const res = await request(makeApp("u1"))
      .post(`/api/v1/garden-beds/${BED}/plantings`)
      .send({
        ...VALID,
        cropName: "  Tomato ",
        variety: " Roma ",
        initialQuantityUnit: " plants ",
        notes: " Sunny corner ",
      });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: PLANTING, capabilities: ["view"] });
    expect(services.createPlanting).toHaveBeenCalledWith("u1", BED, {
      ...VALID,
      variety: "Roma",
      notes: "Sunny corner",
    });
  });

  it("stores an empty variety or notes as nothing", async () => {
    services.createPlanting.mockResolvedValue({});

    await request(makeApp("u1"))
      .post(`/api/v1/garden-beds/${BED}/plantings`)
      .send({ ...VALID, variety: "  ", notes: "" });

    expect(services.createPlanting).toHaveBeenCalledWith("u1", BED, {
      ...VALID,
      variety: null,
      notes: null,
    });
  });

  it("accepts a decimal quantity and a date-time with an offset", async () => {
    services.createPlanting.mockResolvedValue({});

    const res = await request(makeApp("u1"))
      .post(`/api/v1/garden-beds/${BED}/plantings`)
      .send({ ...VALID, initialQuantity: "2.5", plantedAt: "2026-03-15T12:00:00+02:00" });

    expect(res.status).toBe(201);
  });

  it("accepts the longest values allowed", async () => {
    services.createPlanting.mockResolvedValue({});

    const res = await request(makeApp("u1"))
      .post(`/api/v1/garden-beds/${BED}/plantings`)
      .send({
        cropName: "a".repeat(100),
        variety: "b".repeat(100),
        cropCategory: "root",
        plantingMethod: "seed",
        plantedAt: VALID.plantedAt,
        initialQuantity: `1.${"1".repeat(18)}`,
        initialQuantityUnit: "c".repeat(50),
        notes: "d".repeat(2000),
        gridRow: 13,
        gridColumn: 13,
      });

    expect(res.status).toBe(201);
  });

  it.each([
    ["a missing crop", { cropName: undefined }, "cropName"],
    ["a blank crop", { cropName: "   " }, "cropName"],
    ["a crop over 100 characters", { cropName: "a".repeat(101) }, "cropName"],
    ["a variety over 100 characters", { variety: "a".repeat(101) }, "variety"],
    ["a missing crop category", { cropCategory: undefined }, "cropCategory"],
    ["an unknown crop category", { cropCategory: "herb" }, "cropCategory"],
    ["a missing planting method", { plantingMethod: undefined }, "plantingMethod"],
    ["an unknown planting method", { plantingMethod: "cutting" }, "plantingMethod"],
    ["a missing date", { plantedAt: undefined }, "plantedAt"],
    ["a date without a time", { plantedAt: "2026-03-15" }, "plantedAt"],
    ["a date-time without an offset", { plantedAt: "2026-03-15T12:00:00" }, "plantedAt"],
    ["a quantity of zero", { initialQuantity: "0" }, "initialQuantity"],
    ["a negative quantity", { initialQuantity: "-2" }, "initialQuantity"],
    ["a quantity that isn't a number", { initialQuantity: "six" }, "initialQuantity"],
    ["a quantity sent as a number", { initialQuantity: 6 }, "initialQuantity"],
    ["a quantity over 20 characters", { initialQuantity: "1".repeat(21) }, "initialQuantity"],
    ["a blank unit", { initialQuantityUnit: " " }, "initialQuantityUnit"],
    ["a unit over 50 characters", { initialQuantityUnit: "a".repeat(51) }, "initialQuantityUnit"],
    ["notes over 2000 characters", { notes: "a".repeat(2001) }, "notes"],
    ["an unknown field", { status: "completed" }, "status"],
  ])("rejects %s", async (_label, change, field) => {
    const res = await request(makeApp("u1"))
      .post(`/api/v1/garden-beds/${BED}/plantings`)
      .send({ ...VALID, ...change });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain(field);
    expect(services.createPlanting).not.toHaveBeenCalled();
  });

  it("passes on a service error", async () => {
    services.createPlanting.mockRejectedValue(
      Object.assign(new Error("Garden bed not found."), { status: 404 }),
    );

    const res = await request(makeApp("u1"))
      .post(`/api/v1/garden-beds/${BED}/plantings`)
      .send(VALID);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Garden bed not found." });
  });
});

describe("GET /garden-beds/:gardenBedId/units", () => {
  it("returns the units used here and elsewhere", async () => {
    const units = { thisGarden: [{ unit: "flats", count: 2 }], elsewhere: [] };
    services.listUnits.mockResolvedValue(units);

    const res = await request(makeApp("u1")).get(`/api/v1/garden-beds/${BED}/units`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(units);
    expect(services.listUnits).toHaveBeenCalledWith("u1", BED);
  });
});

describe("GET /plantings/:plantingId", () => {
  it("returns the planting", async () => {
    services.getPlanting.mockResolvedValue({ id: PLANTING });

    const res = await request(makeApp("u1")).get(`/api/v1/plantings/${PLANTING}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: PLANTING });
    expect(services.getPlanting).toHaveBeenCalledWith("u1", PLANTING);
  });

  it("passes on a 404", async () => {
    services.getPlanting.mockRejectedValue(
      Object.assign(new Error("Planting not found."), { status: 404 }),
    );

    const res = await request(makeApp("u1")).get(`/api/v1/plantings/${PLANTING}`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Planting not found." });
  });
});

describe("PATCH /plantings/:plantingId", () => {
  it("sends only the fields given", async () => {
    services.updatePlanting.mockResolvedValue({ id: PLANTING });

    const res = await request(makeApp("u1"))
      .patch(`/api/v1/plantings/${PLANTING}`)
      .send({ cropName: " Basil ", initialQuantity: "12" });

    expect(res.status).toBe(200);
    expect(services.updatePlanting).toHaveBeenCalledWith("u1", PLANTING, {
      cropName: "Basil",
      initialQuantity: "12",
    });
  });

  it("changes the crop category and planting method", async () => {
    services.updatePlanting.mockResolvedValue({});

    const res = await request(makeApp("u1"))
      .patch(`/api/v1/plantings/${PLANTING}`)
      .send({ cropCategory: "leafy_green", plantingMethod: "seed" });

    expect(res.status).toBe(200);
    expect(services.updatePlanting).toHaveBeenCalledWith("u1", PLANTING, {
      cropCategory: "leafy_green",
      plantingMethod: "seed",
    });
  });

  it("clears variety and notes with null or an empty string", async () => {
    services.updatePlanting.mockResolvedValue({});

    await request(makeApp("u1"))
      .patch(`/api/v1/plantings/${PLANTING}`)
      .send({ variety: null, notes: " " });

    expect(services.updatePlanting).toHaveBeenCalledWith("u1", PLANTING, {
      variety: null,
      notes: null,
    });
  });

  it.each([
    ["an empty body", {}],
    ["a null crop", { cropName: null }],
    ["a null quantity", { initialQuantity: null }],
    ["a bad date", { plantedAt: "March 15" }],
    ["a null crop category", { cropCategory: null }],
    ["an unknown planting method", { plantingMethod: "cutting" }],
    ["an unknown field", { gardenBedId: BED }],
  ])("rejects %s", async (_label, body) => {
    const res = await request(makeApp("u1")).patch(`/api/v1/plantings/${PLANTING}`).send(body);

    expect(res.status).toBe(400);
    expect(services.updatePlanting).not.toHaveBeenCalled();
  });

  it("passes on a 403", async () => {
    services.updatePlanting.mockRejectedValue(
      Object.assign(new Error("You do not have permission to change this planting."), {
        status: 403,
      }),
    );

    const res = await request(makeApp("u1"))
      .patch(`/api/v1/plantings/${PLANTING}`)
      .send({ cropName: "Basil" });

    expect(res.status).toBe(403);
  });
});

describe("DELETE /plantings/:plantingId", () => {
  it("deletes the planting", async () => {
    services.deletePlanting.mockResolvedValue(undefined);

    const res = await request(makeApp("u1")).delete(`/api/v1/plantings/${PLANTING}`);

    expect(res.status).toBe(204);
    expect(services.deletePlanting).toHaveBeenCalledWith("u1", PLANTING);
  });
});

describe("planting cells", () => {
  it.each([
    ["no cell", { gridRow: undefined, gridColumn: undefined }],
    ["a row without a column", { gridColumn: undefined }],
    ["row 0", { gridRow: 0 }],
    ["a fractional column", { gridColumn: 1.5 }],
  ])("refuses to create a planting with %s", async (_name, change) => {
    const res = await request(makeApp("u1"))
      .post(`/api/v1/garden-beds/${BED}/plantings`)
      .send({ ...VALID, ...change });

    expect(res.status).toBe(400);
    expect(services.createPlanting).not.toHaveBeenCalled();
  });

  it("moves a planting, finishes it, or reopens it", async () => {
    services.updatePlanting.mockResolvedValue({ id: PLANTING });

    for (const body of [
      { gridRow: 1, gridColumn: 4 },
      { status: "completed" },
      { status: "active" },
    ]) {
      const res = await request(makeApp("u1")).patch(`/api/v1/plantings/${PLANTING}`).send(body);
      expect(res.status).toBe(200);
      expect(services.updatePlanting).toHaveBeenLastCalledWith("u1", PLANTING, body);
    }
  });

  it.each([
    ["a row without a column", { gridRow: 1 }],
    ["an unknown status", { status: "planned" }],
    ["a null cell", { gridRow: null, gridColumn: null }],
  ])("refuses to change a planting with %s", async (_name, body) => {
    const res = await request(makeApp("u1")).patch(`/api/v1/plantings/${PLANTING}`).send(body);

    expect(res.status).toBe(400);
    expect(services.updatePlanting).not.toHaveBeenCalled();
  });
});

describe("PATCH /garden-beds/:gardenBedId/planting-positions", () => {
  const OTHER = "77777777-7777-4777-8777-777777777777";

  it("moves several plantings at once and returns the bed's unfinished plantings", async () => {
    services.movePlantings.mockResolvedValue([{ id: PLANTING }, { id: OTHER }]);
    const moves = [
      { plantingId: PLANTING, gridRow: 1, gridColumn: 1 },
      { plantingId: OTHER, gridRow: 2, gridColumn: 2 },
    ];

    const res = await request(makeApp("u1"))
      .patch(`/api/v1/garden-beds/${BED}/planting-positions`)
      .send({ moves, expectedPositions: moves });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [{ id: PLANTING }, { id: OTHER }], nextCursor: null });
    expect(services.movePlantings).toHaveBeenCalledWith("u1", BED, moves, moves);
  });

  it.each([
    ["no moves", { moves: [] }],
    [
      "the same planting twice",
      {
        moves: [
          { plantingId: PLANTING, gridRow: 1, gridColumn: 1 },
          { plantingId: PLANTING, gridRow: 2, gridColumn: 2 },
        ],
      },
    ],
    ["a move without a column", { moves: [{ plantingId: PLANTING, gridRow: 1 }] }],
    [
      "a planting id that isn't a uuid",
      { moves: [{ plantingId: "p", gridRow: 1, gridColumn: 1 }] },
    ],
    [
      "more moves than a grid holds",
      {
        moves: Array.from({ length: 170 }, (_, i) => ({
          plantingId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
          gridRow: 1,
          gridColumn: 1,
        })),
      },
    ],
    [
      "unknown fields",
      { moves: [{ plantingId: PLANTING, gridRow: 1, gridColumn: 1 }], save: true },
    ],
  ])("refuses %s", async (_name, body) => {
    const res = await request(makeApp("u1"))
      .patch(`/api/v1/garden-beds/${BED}/planting-positions`)
      .send({ expectedPositions: [], ...body });

    expect(res.status).toBe(400);
    expect(services.movePlantings).not.toHaveBeenCalled();
  });

  it("requires the original arrangement", async () => {
    const res = await request(makeApp("u1"))
      .patch(`/api/v1/garden-beds/${BED}/planting-positions`)
      .send({ moves: [{ plantingId: PLANTING, gridRow: 1, gridColumn: 1 }] });
    expect(res.status).toBe(400);
    expect(services.movePlantings).not.toHaveBeenCalled();
  });

  it("needs a signed-in user", async () => {
    const res = await request(makeApp())
      .patch(`/api/v1/garden-beds/${BED}/planting-positions`)
      .send({ moves: [{ plantingId: PLANTING, gridRow: 1, gridColumn: 1 }] });

    expect(res.status).toBe(401);
  });
});

describe("planting dates", () => {
  // 9:45 PM on Nov 11 in Atlanta, when it's already Nov 12 in UTC and in the earliest time zone.
  const NOW = new Date("2026-11-12T02:45:00.000Z");

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    services.createPlanting.mockResolvedValue({ id: PLANTING });
    services.updatePlanting.mockResolvedValue({ id: PLANTING });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("accepts today somewhere on Earth, so nobody's today is refused", async () => {
    const res = await request(makeApp("u1"))
      .post(`/api/v1/garden-beds/${BED}/plantings`)
      .send({ ...VALID, plantedAt: "2026-11-12T12:00:00.000Z" });

    expect(res.status).toBe(201);
  });

  it("refuses a day that hasn't come anywhere yet", async () => {
    const res = await request(makeApp("u1"))
      .post(`/api/v1/garden-beds/${BED}/plantings`)
      .send({ ...VALID, plantedAt: "2026-11-13T12:00:00.000Z" });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("plantedAt: Can't be in the future");
    expect(services.createPlanting).not.toHaveBeenCalled();
  });

  it("refuses moving a planting's date into the future", async () => {
    const res = await request(makeApp("u1"))
      .patch(`/api/v1/plantings/${PLANTING}`)
      .send({ plantedAt: "2026-12-01T12:00:00.000Z" });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("plantedAt: Can't be in the future");
    expect(services.updatePlanting).not.toHaveBeenCalled();
  });

  it("answers text that isn't a date with 400, not a server error", async () => {
    const res = await request(makeApp("u1"))
      .post(`/api/v1/garden-beds/${BED}/plantings`)
      .send({ ...VALID, plantedAt: "not-a-date" });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("plantedAt");
  });

  it("still lets other changes through without a date", async () => {
    const res = await request(makeApp("u1"))
      .patch(`/api/v1/plantings/${PLANTING}`)
      .send({ cropName: "Basil" });

    expect(res.status).toBe(200);
  });
});
