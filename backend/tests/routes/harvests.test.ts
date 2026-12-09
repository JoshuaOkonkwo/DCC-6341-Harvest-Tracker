import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeCursor } from "../../src/lib/pagination.js";
import { errorHandler } from "../../src/middleware/errorHandler.js";

const services = vi.hoisted(() => ({
  createHarvest: vi.fn(),
  listHarvests: vi.fn(),
  getHarvest: vi.fn(),
  updateHarvestDetails: vi.fn(),
  deleteHarvest: vi.fn(),
}));

vi.mock("../../src/services/harvestService.js", () => services);

import harvestsRouter from "../../src/routes/harvests.js";

const PLANTING = "55555555-5555-4555-8555-555555555555";
const HARVEST = "88888888-8888-4888-8888-888888888888";
// Harvest dates are calendar days, sent at noon UTC as the app does.
const HARVESTED_AT = "2026-06-10T12:00:00.000Z";
const FILE = "99999999-9999-4999-8999-999999999999";
const OTHER_FILE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const VALID = { harvestedAt: HARVESTED_AT, yieldQuantity: "3", yieldUnit: "lb" };

function makeApp(userId?: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (userId) (req as unknown as { user: { id: string } }).user = { id: userId };
    next();
  });
  app.use("/api/v1", harvestsRouter);
  app.use(errorHandler);
  return app;
}

function post(body: object) {
  return request(makeApp("u1")).post(`/api/v1/plantings/${PLANTING}/harvests`).send(body);
}

beforeEach(() => {
  for (const service of Object.values(services)) service.mockReset();
});

describe("authentication", () => {
  it.each([
    ["get", `/api/v1/plantings/${PLANTING}/harvests`],
    ["post", `/api/v1/plantings/${PLANTING}/harvests`],
    ["get", `/api/v1/harvests/${HARVEST}`],
    ["patch", `/api/v1/harvests/${HARVEST}`],
    ["delete", `/api/v1/harvests/${HARVEST}`],
  ] as const)("%s %s needs a signed-in user", async (method, path) => {
    const res = await request(makeApp())[method](path).send(VALID);

    expect(res.status).toBe(401);
    for (const service of Object.values(services)) expect(service).not.toHaveBeenCalled();
  });
});

describe("invalid ids", () => {
  it.each([
    ["get", "/api/v1/plantings/nope/harvests", "Invalid planting id"],
    ["post", "/api/v1/plantings/nope/harvests", "Invalid planting id"],
    ["get", "/api/v1/harvests/nope", "Invalid harvest id"],
    ["patch", "/api/v1/harvests/nope", "Invalid harvest id"],
    ["delete", "/api/v1/harvests/nope", "Invalid harvest id"],
  ] as const)("%s %s is a 400", async (method, path, message) => {
    const res = await request(makeApp("u1"))[method](path).send(VALID);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: message });
    for (const service of Object.values(services)) expect(service).not.toHaveBeenCalled();
  });
});

describe("GET /plantings/:plantingId/harvests", () => {
  it("returns a page, with an opaque cursor for the next one", async () => {
    const next = { createdAt: "2026-06-10 12:00:00+00", id: HARVEST };
    services.listHarvests.mockResolvedValue({ items: [{ id: HARVEST }], next });

    const res = await request(makeApp("u1")).get(`/api/v1/plantings/${PLANTING}/harvests`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [{ id: HARVEST }], nextCursor: encodeCursor(next) });
    expect(services.listHarvests).toHaveBeenCalledWith("u1", PLANTING, {
      limit: 20,
      after: undefined,
    });
  });

  it("passes a limit and cursor through", async () => {
    services.listHarvests.mockResolvedValue({ items: [], next: null });
    const cursor = { createdAt: "2026-06-10 12:00:00+00", id: HARVEST };

    const res = await request(makeApp("u1")).get(
      `/api/v1/plantings/${PLANTING}/harvests?limit=5&cursor=${encodeCursor(cursor)}`,
    );

    expect(res.status).toBe(200);
    expect(res.body.nextCursor).toBeNull();
    expect(services.listHarvests).toHaveBeenCalledWith("u1", PLANTING, {
      limit: 5,
      after: cursor,
    });
  });

  it.each([["limit=0"], ["limit=101"], ["cursor=nope"]])("rejects %s", async (query) => {
    const res = await request(makeApp("u1")).get(`/api/v1/plantings/${PLANTING}/harvests?${query}`);

    expect(res.status).toBe(400);
    expect(services.listHarvests).not.toHaveBeenCalled();
  });
});

describe("GET /harvests/:harvestId", () => {
  it("returns the harvest", async () => {
    services.getHarvest.mockResolvedValue({ id: HARVEST, photos: [] });

    const res = await request(makeApp("u1")).get(`/api/v1/harvests/${HARVEST}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: HARVEST, photos: [] });
    expect(services.getHarvest).toHaveBeenCalledWith("u1", HARVEST);
  });

  it("passes on the service's 404", async () => {
    services.getHarvest.mockRejectedValue(
      Object.assign(new Error("Harvest not found."), { status: 404 }),
    );

    const res = await request(makeApp("u1")).get(`/api/v1/harvests/${HARVEST}`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Harvest not found." });
  });
});

describe("POST /plantings/:plantingId/harvests", () => {
  it("records the harvest from trimmed values", async () => {
    services.createHarvest.mockResolvedValue({ id: HARVEST });

    const res = await post({
      harvestedAt: HARVESTED_AT,
      yieldQuantity: " 3.5 ",
      yieldUnit: " lb ",
      destination: "  Cafeteria ",
      notes: " First pick ",
    });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: HARVEST });
    expect(services.createHarvest).toHaveBeenCalledWith("u1", PLANTING, {
      harvestedAt: HARVESTED_AT,
      yieldQuantity: "3.5",
      yieldUnit: "lb",
      destination: "Cafeteria",
      notes: "First pick",
      photos: [],
    });
  });

  it("needs only the date, quantity and unit", async () => {
    services.createHarvest.mockResolvedValue({});

    const res = await post(VALID);

    expect(res.status).toBe(201);
    expect(services.createHarvest).toHaveBeenCalledWith("u1", PLANTING, { ...VALID, photos: [] });
  });

  it("stores an empty destination and notes as nothing", async () => {
    services.createHarvest.mockResolvedValue({});

    const res = await post({ ...VALID, destination: "  ", notes: "" });

    expect(res.status).toBe(201);
    expect(services.createHarvest).toHaveBeenCalledWith("u1", PLANTING, {
      ...VALID,
      destination: null,
      notes: null,
      photos: [],
    });
  });

  it("accepts standard and custom units, and any destination", async () => {
    services.createHarvest.mockResolvedValue({});

    for (const [yieldUnit, destination] of [
      ["kg", "Donated"],
      ["bunches", "Taken home by students"],
      ["Heads", "Farmers' market"],
    ]) {
      const res = await post({ ...VALID, yieldUnit, destination });
      expect(res.status).toBe(201);
    }
    expect(services.createHarvest).toHaveBeenCalledTimes(3);
  });

  it("accepts photos, with a trimmed caption", async () => {
    services.createHarvest.mockResolvedValue({});

    const res = await post({
      ...VALID,
      photos: [{ storedFileId: FILE, caption: " Full basket " }, { storedFileId: OTHER_FILE }],
    });

    expect(res.status).toBe(201);
    expect(services.createHarvest).toHaveBeenCalledWith("u1", PLANTING, {
      ...VALID,
      photos: [{ storedFileId: FILE, caption: "Full basket" }, { storedFileId: OTHER_FILE }],
    });
  });

  it("accepts the longest values allowed, and up to 10 photos", async () => {
    services.createHarvest.mockResolvedValue({});
    const photos = Array.from({ length: 10 }, (_, index) => ({
      storedFileId: `99999999-9999-4999-8999-${String(index).padStart(12, "0")}`,
    }));

    const res = await post({
      harvestedAt: HARVESTED_AT,
      yieldQuantity: `1.${"1".repeat(18)}`,
      yieldUnit: "u".repeat(50),
      destination: "d".repeat(100),
      notes: "n".repeat(2000),
      photos,
    });

    expect(res.status).toBe(201);
  });

  it("accepts a date-time with an offset", async () => {
    services.createHarvest.mockResolvedValue({});

    const res = await post({ ...VALID, harvestedAt: "2026-06-10T12:00:00+02:00" });

    expect(res.status).toBe(201);
  });

  it.each([
    ["a missing date", { harvestedAt: undefined }, "harvestedAt"],
    ["a date without a time", { harvestedAt: "2026-06-10" }, "harvestedAt"],
    ["a date-time without an offset", { harvestedAt: "2026-06-10T12:00:00" }, "harvestedAt"],
    ["a date that isn't one", { harvestedAt: "yesterday" }, "harvestedAt"],
    [
      "a date in the future",
      { harvestedAt: "2999-01-01T12:00:00.000Z" },
      "harvestedAt: Can't be in the future",
    ],
    ["a missing quantity", { yieldQuantity: undefined }, "yieldQuantity"],
    ["a quantity of 0", { yieldQuantity: "0" }, "yieldQuantity: Must be greater than 0"],
    ["a negative quantity", { yieldQuantity: "-2" }, "yieldQuantity"],
    ["a quantity that isn't a number", { yieldQuantity: "lots" }, "yieldQuantity"],
    ["a quantity sent as a number", { yieldQuantity: 3 }, "yieldQuantity"],
    ["a quantity over 20 characters", { yieldQuantity: "1".repeat(21) }, "yieldQuantity"],
    ["a missing unit", { yieldUnit: undefined }, "yieldUnit"],
    ["a blank unit", { yieldUnit: "  " }, "yieldUnit"],
    ["a unit over 50 characters", { yieldUnit: "a".repeat(51) }, "yieldUnit"],
    ["a destination over 100 characters", { destination: "a".repeat(101) }, "destination"],
    ["notes over 2000 characters", { notes: "a".repeat(2001) }, "notes"],
    ["an unknown field", { recordedByUserId: "someone-else" }, "recordedByUserId"],
  ])("rejects %s", async (_label, change, expected) => {
    const res = await post({ ...VALID, ...change });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("Invalid harvest details");
    expect(res.body.error).toContain(expected);
    expect(services.createHarvest).not.toHaveBeenCalled();
  });

  it.each([
    ["more than 10 photos", Array(11).fill({ storedFileId: FILE }), "photos"],
    ["photos that aren't a list", { storedFileId: FILE }, "photos"],
    ["a missing file id", [{ caption: "x" }], "photos.0.storedFileId"],
    ["a file id that isn't one", [{ storedFileId: "nope" }], "photos.0.storedFileId"],
    ["a blank caption", [{ storedFileId: FILE, caption: "  " }], "photos.0.caption"],
    [
      "a caption over 500 characters",
      [{ storedFileId: FILE, caption: "a".repeat(501) }],
      "photos.0.caption",
    ],
    ["an unknown photo field", [{ storedFileId: FILE, url: "x" }], '"url"'],
    [
      "the same file twice",
      [{ storedFileId: FILE }, { storedFileId: FILE }],
      "photos.1.storedFileId: Each photo can be added once",
    ],
  ])("rejects %s", async (_label, photos, expected) => {
    const res = await post({ ...VALID, photos });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain(expected);
    expect(services.createHarvest).not.toHaveBeenCalled();
  });

  it("passes on the service's refusal", async () => {
    services.createHarvest.mockRejectedValue(
      Object.assign(new Error("You do not have permission."), { status: 403 }),
    );

    const res = await post(VALID);

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "You do not have permission." });
  });
});

function patch(body: object) {
  return request(makeApp("u1")).patch(`/api/v1/harvests/${HARVEST}`).send(body);
}

describe("PATCH /harvests/:harvestId", () => {
  it("changes only the fields sent, trimmed", async () => {
    services.updateHarvestDetails.mockResolvedValue({ id: HARVEST });

    const res = await patch({ yieldQuantity: " 4 ", yieldUnit: " kg " });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: HARVEST });
    expect(services.updateHarvestDetails).toHaveBeenCalledWith("u1", HARVEST, {
      yieldQuantity: "4",
      yieldUnit: "kg",
    });
  });

  it("changes the date", async () => {
    services.updateHarvestDetails.mockResolvedValue({});

    const res = await patch({ harvestedAt: HARVESTED_AT });

    expect(res.status).toBe(200);
    expect(services.updateHarvestDetails).toHaveBeenCalledWith("u1", HARVEST, {
      harvestedAt: HARVESTED_AT,
    });
  });

  it.each([
    ["null", null],
    ["empty text", "  "],
  ])("clears the destination and notes with %s", async (_label, value) => {
    services.updateHarvestDetails.mockResolvedValue({});

    const res = await patch({ destination: value, notes: value });

    expect(res.status).toBe(200);
    expect(services.updateHarvestDetails).toHaveBeenCalledWith("u1", HARVEST, {
      destination: null,
      notes: null,
    });
  });

  it.each([
    ["an empty body", {}, "Provide at least one field to change"],
    ["a date in the future", { harvestedAt: "2999-01-01T12:00:00.000Z" }, "harvestedAt"],
    ["a date without an offset", { harvestedAt: "2026-06-10T12:00:00" }, "harvestedAt"],
    ["a null date", { harvestedAt: null }, "harvestedAt"],
    ["a quantity of 0", { yieldQuantity: "0" }, "yieldQuantity"],
    ["a null quantity", { yieldQuantity: null }, "yieldQuantity"],
    ["a blank unit", { yieldUnit: " " }, "yieldUnit"],
    ["a null unit", { yieldUnit: null }, "yieldUnit"],
    ["a destination over 100 characters", { destination: "a".repeat(101) }, "destination"],
    ["notes over 2000 characters", { notes: "a".repeat(2001) }, "notes"],
    ["photos, which are changed one by one", { photos: [] }, "photos"],
    ["a new recorder", { recordedByUserId: "someone-else" }, "recordedByUserId"],
    ["a new planting", { plantingId: PLANTING }, "plantingId"],
  ])("rejects %s", async (_label, body, expected) => {
    const res = await patch(body);

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("Invalid harvest details");
    expect(res.body.error).toContain(expected);
    expect(services.updateHarvestDetails).not.toHaveBeenCalled();
  });

  it("passes on the service's refusal", async () => {
    services.updateHarvestDetails.mockRejectedValue(
      Object.assign(new Error("You do not have permission to change this harvest."), {
        status: 403,
      }),
    );

    const res = await patch({ notes: "Fixed" });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "You do not have permission to change this harvest." });
  });
});

describe("DELETE /harvests/:harvestId", () => {
  it("deletes the harvest and answers with no content", async () => {
    services.deleteHarvest.mockResolvedValue(undefined);

    const res = await request(makeApp("u1")).delete(`/api/v1/harvests/${HARVEST}`);

    expect(res.status).toBe(204);
    expect(res.body).toEqual({});
    expect(services.deleteHarvest).toHaveBeenCalledWith("u1", HARVEST);
  });

  it("passes on the service's 404", async () => {
    services.deleteHarvest.mockRejectedValue(
      Object.assign(new Error("Harvest not found."), { status: 404 }),
    );

    const res = await request(makeApp("u1")).delete(`/api/v1/harvests/${HARVEST}`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Harvest not found." });
  });
});
