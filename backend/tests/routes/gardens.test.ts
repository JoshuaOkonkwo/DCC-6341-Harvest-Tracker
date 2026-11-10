import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeCursor } from "../../src/lib/pagination.js";
import { errorHandler } from "../../src/middleware/errorHandler.js";

const services = vi.hoisted(() => ({
  createGarden: vi.fn(),
  getGarden: vi.fn(),
  listGardens: vi.fn(),
  updateGarden: vi.fn(),
  deleteGarden: vi.fn(),
  createGardenBed: vi.fn(),
  listGardenBeds: vi.fn(),
  getGardenBed: vi.fn(),
  getGardenBedByQrIdentifier: vi.fn(),
  updateGardenBed: vi.fn(),
  deleteGardenBed: vi.fn(),
}));

vi.mock("../../src/services/gardenService.js", () => ({
  createGarden: services.createGarden,
  getGarden: services.getGarden,
  listGardens: services.listGardens,
  updateGarden: services.updateGarden,
  deleteGarden: services.deleteGarden,
}));
vi.mock("../../src/services/gardenBedService.js", () => ({
  createGardenBed: services.createGardenBed,
  listGardenBeds: services.listGardenBeds,
  getGardenBed: services.getGardenBed,
  getGardenBedByQrIdentifier: services.getGardenBedByQrIdentifier,
  updateGardenBed: services.updateGardenBed,
  deleteGardenBed: services.deleteGardenBed,
}));

import gardenBedsRouter from "../../src/routes/gardenBeds.js";
import gardensRouter from "../../src/routes/gardens.js";

const GARDEN = "44444444-4444-4444-8444-444444444444";
const BED = "66666666-6666-4666-8666-666666666666";
const QR = "77777777-7777-4777-8777-777777777777";
const ORG = "11111111-1111-4111-8111-111111111111";

// Fakes what the real auth middleware will do: set req.user when a user id is given.
function makeApp(userId?: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (userId) (req as unknown as { user: { id: string } }).user = { id: userId };
    next();
  });
  app.use("/api/v1/gardens", gardensRouter);
  app.use("/api/v1/garden-beds", gardenBedsRouter);
  app.use(errorHandler);
  return app;
}

beforeEach(() => {
  for (const service of Object.values(services)) service.mockReset();
});

describe("authentication", () => {
  it.each([
    ["post", "/api/v1/gardens"],
    ["get", "/api/v1/gardens"],
    ["get", `/api/v1/gardens/${GARDEN}`],
    ["patch", `/api/v1/gardens/${GARDEN}`],
    ["delete", `/api/v1/gardens/${GARDEN}`],
    ["post", `/api/v1/gardens/${GARDEN}/garden-beds`],
    ["get", `/api/v1/gardens/${GARDEN}/garden-beds`],
    ["get", `/api/v1/garden-beds/${BED}`],
    ["get", `/api/v1/garden-beds/qr/${QR}`],
    ["patch", `/api/v1/garden-beds/${BED}`],
    ["delete", `/api/v1/garden-beds/${BED}`],
  ] as const)("%s %s needs a signed-in user", async (method, path) => {
    const res = await request(makeApp())[method](path).send({});

    expect(res.status).toBe(401);
    for (const service of Object.values(services)) expect(service).not.toHaveBeenCalled();
  });
});

describe("POST /gardens", () => {
  it("creates a personal garden", async () => {
    services.createGarden.mockResolvedValue({ id: GARDEN, name: "Back yard", capabilities: [] });

    const res = await request(makeApp("u1"))
      .post("/api/v1/gardens")
      .send({ name: "  Back yard  ", description: "By the shed", gridRows: 4, gridColumns: 6 });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: GARDEN, name: "Back yard", capabilities: [] });
    expect(services.createGarden).toHaveBeenCalledWith("u1", {
      name: "Back yard",
      description: "By the shed",
      organizationId: undefined,
      gridRows: 4,
      gridColumns: 6,
    });
  });

  it("creates an organization garden when an organization is given", async () => {
    services.createGarden.mockResolvedValue({ id: GARDEN });

    await request(makeApp("u1"))
      .post("/api/v1/gardens")
      .send({ name: "School garden", organizationId: ORG, gridRows: 13, gridColumns: 1 });

    expect(services.createGarden).toHaveBeenCalledWith("u1", {
      name: "School garden",
      description: undefined,
      organizationId: ORG,
      gridRows: 13,
      gridColumns: 1,
    });
  });

  const SIZE = { gridRows: 4, gridColumns: 6 };

  it.each([
    ["no name", { ...SIZE }],
    ["an empty name", { name: "   ", ...SIZE }],
    ["a name over 100 characters", { name: "x".repeat(101), ...SIZE }],
    ["a description over 500 characters", { name: "Herbs", description: "x".repeat(501), ...SIZE }],
    [
      "an organization id that isn't a uuid",
      { name: "Herbs", organizationId: "my-school", ...SIZE },
    ],
    ["unknown fields", { name: "Herbs", ownerUserId: "u2", ...SIZE }],
    ["no size", { name: "Herbs" }],
    ["no columns", { name: "Herbs", gridRows: 4 }],
    ["no rows", { name: "Herbs", gridColumns: 4 }],
    ["no rows or columns at all", { name: "Herbs", gridRows: 0, gridColumns: 0 }],
    ["more rows than the largest grid", { name: "Herbs", gridRows: 14, gridColumns: 4 }],
    ["more columns than the largest grid", { name: "Herbs", gridRows: 4, gridColumns: 14 }],
    ["a fractional size", { name: "Herbs", gridRows: 2.5, gridColumns: 4 }],
    ["a size written as text", { name: "Herbs", gridRows: "4", gridColumns: 4 }],
  ])("returns 400 for %s", async (_name, body) => {
    const res = await request(makeApp("u1")).post("/api/v1/gardens").send(body);

    expect(res.status).toBe(400);
    expect(services.createGarden).not.toHaveBeenCalled();
  });

  it("passes the service's status through", async () => {
    services.createGarden.mockRejectedValue(
      Object.assign(new Error("Only members who manage the organization can create its gardens."), {
        status: 403,
      }),
    );

    const res = await request(makeApp("u1"))
      .post("/api/v1/gardens")
      .send({ name: "School garden", organizationId: ORG, gridRows: 4, gridColumns: 6 });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      error: "Only members who manage the organization can create its gardens.",
    });
  });
});

describe("GET /gardens", () => {
  it("lists gardens with a cursor", async () => {
    const after = { createdAt: "2026-10-22 17:00:00+00", id: GARDEN };
    const next = { createdAt: "2026-10-22 18:00:00+00", id: BED };
    services.listGardens.mockResolvedValue({ items: [{ id: GARDEN }], next });

    const res = await request(makeApp("u1"))
      .get("/api/v1/gardens")
      .query({ limit: "5", cursor: encodeCursor(after) });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [{ id: GARDEN }], nextCursor: encodeCursor(next) });
    expect(services.listGardens).toHaveBeenCalledWith("u1", { limit: 5, after });
  });

  it("returns 400 for a limit that is too big", async () => {
    const res = await request(makeApp("u1")).get("/api/v1/gardens").query({ limit: "500" });

    expect(res.status).toBe(400);
  });

  it("narrows the list to one organization when asked", async () => {
    services.listGardens.mockResolvedValue({ items: [], next: null });

    const res = await request(makeApp("u1"))
      .get("/api/v1/gardens")
      .query({ organizationId: ORG, limit: "5" });

    expect(res.status).toBe(200);
    expect(services.listGardens).toHaveBeenCalledWith("u1", { limit: 5, organizationId: ORG });
  });

  it("returns 400, naming the field, for an organization id that isn't a uuid", async () => {
    const res = await request(makeApp("u1"))
      .get("/api/v1/gardens")
      .query({ organizationId: "not-a-uuid" });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("organizationId");
    expect(services.listGardens).not.toHaveBeenCalled();
  });

  it("passes a 404 through for an organization the caller isn't in", async () => {
    services.listGardens.mockRejectedValue(
      Object.assign(new Error("Organization not found."), { status: 404 }),
    );

    const res = await request(makeApp("u1")).get("/api/v1/gardens").query({ organizationId: ORG });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Organization not found." });
  });
});

describe("GET /gardens/:gardenId", () => {
  it("returns the garden", async () => {
    services.getGarden.mockResolvedValue({ id: GARDEN, capabilities: ["view"] });

    const res = await request(makeApp("u1")).get(`/api/v1/gardens/${GARDEN}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: GARDEN, capabilities: ["view"] });
    expect(services.getGarden).toHaveBeenCalledWith("u1", GARDEN);
  });

  it("returns 400 for an invalid garden id", async () => {
    const res = await request(makeApp("u1")).get("/api/v1/gardens/nope");

    expect(res.status).toBe(400);
    expect(services.getGarden).not.toHaveBeenCalled();
  });

  it("passes a 404 through", async () => {
    services.getGarden.mockRejectedValue(
      Object.assign(new Error("Garden not found."), { status: 404 }),
    );

    const res = await request(makeApp("u1")).get(`/api/v1/gardens/${GARDEN}`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Garden not found." });
  });
});

describe("public gardens", () => {
  it("can be created public", async () => {
    services.createGarden.mockResolvedValue({ id: GARDEN });

    await request(makeApp("u1"))
      .post("/api/v1/gardens")
      .send({ name: "Front yard", isPublic: true, gridRows: 3, gridColumns: 3 });

    expect(services.createGarden).toHaveBeenCalledWith(
      "u1",
      expect.objectContaining({ isPublic: true }),
    );
  });

  it("can be made public or private later", async () => {
    services.updateGarden.mockResolvedValue({ id: GARDEN });

    await request(makeApp("u1")).patch(`/api/v1/gardens/${GARDEN}`).send({ isPublic: false });

    expect(services.updateGarden).toHaveBeenCalledWith("u1", GARDEN, { isPublic: false });
  });

  it("refuses anything but true or false", async () => {
    const res = await request(makeApp("u1"))
      .patch(`/api/v1/gardens/${GARDEN}`)
      .send({ isPublic: "yes" });

    expect(res.status).toBe(400);
    expect(services.updateGarden).not.toHaveBeenCalled();
  });
});

describe("PATCH /gardens/:gardenId", () => {
  it("changes a garden", async () => {
    services.updateGarden.mockResolvedValue({ id: GARDEN, name: "Front yard" });

    const res = await request(makeApp("u1"))
      .patch(`/api/v1/gardens/${GARDEN}`)
      .send({ name: " Front yard ", gridRows: 8 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: GARDEN, name: "Front yard" });
    expect(services.updateGarden).toHaveBeenCalledWith("u1", GARDEN, {
      name: "Front yard",
      gridRows: 8,
    });
  });

  it("can clear the description with null", async () => {
    services.updateGarden.mockResolvedValue({ id: GARDEN });

    await request(makeApp("u1")).patch(`/api/v1/gardens/${GARDEN}`).send({ description: null });

    expect(services.updateGarden).toHaveBeenCalledWith("u1", GARDEN, { description: null });
  });

  it.each([
    ["an empty body", {}],
    ["an empty name", { name: "  " }],
    ["a name over 100 characters", { name: "x".repeat(101) }],
    ["more rows than the largest grid", { gridRows: 14 }],
    ["no columns", { gridColumns: 0 }],
    ["a fractional size", { gridRows: 2.5 }],
    ["a null size", { gridRows: null }],
    ["a new owner", { name: "Herbs", ownerUserId: "u2" }],
    ["a different organization", { name: "Herbs", organizationId: ORG }],
  ])("returns 400 for %s", async (_name, body) => {
    const res = await request(makeApp("u1")).patch(`/api/v1/gardens/${GARDEN}`).send(body);

    expect(res.status).toBe(400);
    expect(services.updateGarden).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid garden id", async () => {
    const res = await request(makeApp("u1")).patch("/api/v1/gardens/nope").send({ name: "X" });

    expect(res.status).toBe(400);
    expect(services.updateGarden).not.toHaveBeenCalled();
  });

  it("passes a 409 through, naming the bed in the way", async () => {
    services.updateGarden.mockRejectedValue(
      Object.assign(new Error("Move or delete Tomatoes first."), { status: 409 }),
    );

    const res = await request(makeApp("u1"))
      .patch(`/api/v1/gardens/${GARDEN}`)
      .send({ gridRows: 2 });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "Move or delete Tomatoes first." });
  });
});

describe("DELETE /gardens/:gardenId", () => {
  it("removes the garden and returns 204", async () => {
    services.deleteGarden.mockResolvedValue(undefined);

    const res = await request(makeApp("u1")).delete(`/api/v1/gardens/${GARDEN}`);

    expect(res.status).toBe(204);
    expect(services.deleteGarden).toHaveBeenCalledWith("u1", GARDEN);
  });

  it("returns 400 for an invalid garden id", async () => {
    const res = await request(makeApp("u1")).delete("/api/v1/gardens/nope");

    expect(res.status).toBe(400);
    expect(services.deleteGarden).not.toHaveBeenCalled();
  });

  it("passes a 403 through", async () => {
    services.deleteGarden.mockRejectedValue(
      Object.assign(new Error("You do not have permission to delete this garden."), {
        status: 403,
      }),
    );

    const res = await request(makeApp("u1")).delete(`/api/v1/gardens/${GARDEN}`);

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "You do not have permission to delete this garden." });
  });
});

describe("garden beds of a garden", () => {
  it("POST adds a bed", async () => {
    services.createGardenBed.mockResolvedValue({ id: BED, name: "Bed A" });

    const res = await request(makeApp("u1"))
      .post(`/api/v1/gardens/${GARDEN}/garden-beds`)
      .send({ name: " Bed A ", description: "Sunny", gridRow: 2, gridColumn: 3 });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: BED, name: "Bed A" });
    expect(services.createGardenBed).toHaveBeenCalledWith("u1", GARDEN, {
      name: "Bed A",
      description: "Sunny",
      gridRow: 2,
      gridColumn: 3,
    });
  });

  it("POST passes a 409 through when the cell is taken", async () => {
    services.createGardenBed.mockRejectedValue(
      Object.assign(new Error("That spot already has a bed."), { status: 409 }),
    );

    const res = await request(makeApp("u1"))
      .post(`/api/v1/gardens/${GARDEN}/garden-beds`)
      .send({ name: "Bed A", gridRow: 1, gridColumn: 1 });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "That spot already has a bed." });
  });

  it.each([
    ["no name", { gridRow: 1, gridColumn: 1 }],
    ["an empty name", { name: "", gridRow: 1, gridColumn: 1 }],
    ["a name over 100 characters", { name: "x".repeat(101), gridRow: 1, gridColumn: 1 }],
    [
      "a description over 500 characters",
      { name: "Bed A", description: "x".repeat(501), gridRow: 1, gridColumn: 1 },
    ],
    [
      "unknown fields",
      { name: "Bed A", gridRow: 1, gridColumn: 1, gardenId: GARDEN, qrIdentifier: "mine" },
    ],
    ["no cell at all, since every bed has one", { name: "Bed A" }],
    ["a row without a column", { name: "Bed A", gridRow: 1 }],
    ["a column without a row", { name: "Bed A", gridColumn: 1 }],
    ["row 0", { name: "Bed A", gridRow: 0, gridColumn: 1 }],
    ["a negative column", { name: "Bed A", gridRow: 1, gridColumn: -2 }],
    ["a fractional row", { name: "Bed A", gridRow: 1.5, gridColumn: 1 }],
    ["a position written as text", { name: "Bed A", gridRow: "1", gridColumn: 1 }],
    ["a null position", { name: "Bed A", gridRow: null, gridColumn: null }],
  ])("POST returns 400 for %s", async (_name, body) => {
    const res = await request(makeApp("u1"))
      .post(`/api/v1/gardens/${GARDEN}/garden-beds`)
      .send(body);

    expect(res.status).toBe(400);
    expect(services.createGardenBed).not.toHaveBeenCalled();
  });

  it("POST returns 400 for an invalid garden id", async () => {
    const res = await request(makeApp("u1"))
      .post("/api/v1/gardens/nope/garden-beds")
      .send({ name: "Bed A", gridRow: 1, gridColumn: 1 });

    expect(res.status).toBe(400);
  });

  it("GET lists the beds with a cursor", async () => {
    const next = { createdAt: "2026-10-22 18:00:00+00", id: BED };
    services.listGardenBeds.mockResolvedValue({ items: [{ id: BED }], next });

    const res = await request(makeApp("u1")).get(`/api/v1/gardens/${GARDEN}/garden-beds`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [{ id: BED }], nextCursor: encodeCursor(next) });
    expect(services.listGardenBeds).toHaveBeenCalledWith("u1", GARDEN, {
      limit: 20,
      after: undefined,
    });
  });
});

describe("GET /garden-beds/qr/:qrIdentifier", () => {
  it("returns the bed the code names", async () => {
    services.getGardenBedByQrIdentifier.mockResolvedValue({ id: BED, qrIdentifier: QR });

    const res = await request(makeApp("u1")).get(`/api/v1/garden-beds/qr/${QR}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: BED, qrIdentifier: QR });
    expect(services.getGardenBedByQrIdentifier).toHaveBeenCalledWith("u1", QR);
    expect(services.getGardenBed).not.toHaveBeenCalled();
  });

  it.each([
    ["plain text", "not-a-code"],
    ["a uuid with extra text", `${QR}-extra`],
    ["a uuid cut short", QR.slice(0, 35)],
    ["a whole QR link", encodeURIComponent(`harvesttracker://beds/qr/${QR}`)],
    ["SQL", encodeURIComponent("' OR 1=1 --")],
  ])("returns 400 for %s", async (_name, code) => {
    const res = await request(makeApp("u1")).get(`/api/v1/garden-beds/qr/${code}`);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Invalid QR code" });
    expect(services.getGardenBedByQrIdentifier).not.toHaveBeenCalled();
  });

  it("passes a 404 through", async () => {
    services.getGardenBedByQrIdentifier.mockRejectedValue(
      Object.assign(new Error("Garden bed not found."), { status: 404 }),
    );

    const res = await request(makeApp("u1")).get(`/api/v1/garden-beds/qr/${QR}`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Garden bed not found." });
  });
});

describe("/garden-beds/:gardenBedId", () => {
  it("GET returns the bed", async () => {
    services.getGardenBed.mockResolvedValue({ id: BED, capabilities: ["view"] });

    const res = await request(makeApp("u1")).get(`/api/v1/garden-beds/${BED}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: BED, capabilities: ["view"] });
    expect(services.getGardenBed).toHaveBeenCalledWith("u1", BED);
  });

  it("PATCH changes a bed", async () => {
    services.updateGardenBed.mockResolvedValue({ id: BED, name: "Raised bed" });

    const res = await request(makeApp("u1"))
      .patch(`/api/v1/garden-beds/${BED}`)
      .send({ name: " Raised bed " });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: BED, name: "Raised bed" });
    expect(services.updateGardenBed).toHaveBeenCalledWith("u1", BED, { name: "Raised bed" });
  });

  it("PATCH can clear the description with null", async () => {
    services.updateGardenBed.mockResolvedValue({ id: BED });

    await request(makeApp("u1")).patch(`/api/v1/garden-beds/${BED}`).send({ description: null });

    expect(services.updateGardenBed).toHaveBeenCalledWith("u1", BED, { description: null });
  });

  it("PATCH moves a bed to a cell", async () => {
    services.updateGardenBed.mockResolvedValue({ id: BED });

    await request(makeApp("u1"))
      .patch(`/api/v1/garden-beds/${BED}`)
      .send({ gridRow: 3, gridColumn: 2 });

    expect(services.updateGardenBed).toHaveBeenCalledWith("u1", BED, { gridRow: 3, gridColumn: 2 });
  });

  it.each([
    ["an empty body", {}],
    ["an empty name", { name: "  " }],
    ["a name over 100 characters", { name: "x".repeat(101) }],
    ["unknown fields", { name: "Bed A", gardenId: GARDEN }],
    ["a new QR identifier", { name: "Bed A", qrIdentifier: QR }],
    ["a row without a column", { gridRow: 1 }],
    ["a column without a row", { gridColumn: 1 }],
    ["a number for the row and null for the column", { gridRow: 1, gridColumn: null }],
    ["null for both, since a bed can't leave the grid", { gridRow: null, gridColumn: null }],
    ["row 0", { gridRow: 0, gridColumn: 1 }],
    ["a fractional column", { gridRow: 1, gridColumn: 2.5 }],
  ])("PATCH returns 400 for %s", async (_name, body) => {
    const res = await request(makeApp("u1")).patch(`/api/v1/garden-beds/${BED}`).send(body);

    expect(res.status).toBe(400);
    expect(services.updateGardenBed).not.toHaveBeenCalled();
  });

  it("DELETE removes the bed and returns 204", async () => {
    services.deleteGardenBed.mockResolvedValue(undefined);

    const res = await request(makeApp("u1")).delete(`/api/v1/garden-beds/${BED}`);

    expect(res.status).toBe(204);
    expect(services.deleteGardenBed).toHaveBeenCalledWith("u1", BED);
  });

  it("passes a 403 through on update and delete", async () => {
    const refused = Object.assign(
      new Error("You do not have permission to update this garden bed."),
      {
        status: 403,
      },
    );
    services.updateGardenBed.mockRejectedValue(refused);
    services.deleteGardenBed.mockRejectedValue(refused);

    const patched = await request(makeApp("u1"))
      .patch(`/api/v1/garden-beds/${BED}`)
      .send({ name: "X" });
    const deleted = await request(makeApp("u1")).delete(`/api/v1/garden-beds/${BED}`);

    expect([patched.status, deleted.status]).toEqual([403, 403]);
    expect(patched.body).toEqual({
      error: "You do not have permission to update this garden bed.",
    });
  });

  it("returns 400 for an invalid bed id", async () => {
    const res = await request(makeApp("u1")).get("/api/v1/garden-beds/nope");

    expect(res.status).toBe(400);
    expect(services.getGardenBed).not.toHaveBeenCalled();
  });
});
