import express from "express";
import request from "supertest";
import { beforeEach, expect, it, vi } from "vitest";
import { encodeCursor } from "../../src/lib/pagination.js";
import { errorHandler } from "../../src/middleware/errorHandler.js";

const services = vi.hoisted(() => ({
  getCurrentYield: vi.fn(),
  listPreviousYields: vi.fn(),
  calculateYieldComparison: vi.fn(),
}));
vi.mock("../../src/services/yieldComparisonService.js", () => services);
vi.mock("../../src/services/harvestService.js", () => ({
  createHarvest: vi.fn(),
  deleteHarvest: vi.fn(),
  getHarvest: vi.fn(),
  listHarvests: vi.fn(),
  updateHarvestDetails: vi.fn(),
}));
import harvestsRouter from "../../src/routes/harvests.js";

const current = "55555555-5555-4555-8555-555555555555";
const prior = "88888888-8888-4888-8888-888888888888";
const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  (req as unknown as { user: { id: string } }).user = { id: "u1" };
  next();
});
app.use("/api/v1", harvestsRouter);
app.use(errorHandler);
const path = `/api/v1/plantings/${current}/yield`;

beforeEach(() => {
  vi.resetAllMocks();
});

it("routes the current unit and pages historical plantings", async () => {
  services.getCurrentYield.mockResolvedValue({ unit: "kg" });
  const total = await request(app).get(`${path}?unit=%20kg%20`);
  expect(total.status).toBe(200);
  expect(services.getCurrentYield).toHaveBeenCalledWith("u1", current, "kg");

  const cursor = { createdAt: "2026-01-01 12:00:00+00", id: prior };
  services.listPreviousYields.mockResolvedValue({ items: [{ id: prior }], next: cursor });
  const history = await request(app).get(`${path}/history?limit=1`);
  expect(history.status).toBe(200);
  expect(history.body).toEqual({ items: [{ id: prior }], nextCursor: encodeCursor(cursor) });
  expect(services.listPreviousYields).toHaveBeenCalledWith("u1", current, {
    limit: 1,
    after: undefined,
  });
});

it.each(["", "0", "-3", "4e2", "1.2.3", "111111111111111111111"])(
  "rejects an invalid manual quantity %j before calculation",
  async (quantity) => {
    const result = await request(app)
      .post(`${path}/comparison`)
      .send({
        unit: "kg",
        baseline: { kind: "manual", quantity, unit: "kg" },
      });
    expect(result.status).toBe(400);
    expect(result.body.error).toContain("baseline.quantity");
    expect(services.calculateYieldComparison).not.toHaveBeenCalled();
  },
);

it("accepts a trimmed positive decimal and unit or a historical planting id", async () => {
  services.calculateYieldComparison.mockResolvedValue({ difference: "0.25" });
  for (const baseline of [
    { kind: "manual", quantity: " 2.5 ", unit: " g " },
    { kind: "historical", plantingId: prior },
  ]) {
    const result = await request(app).post(`${path}/comparison`).send({ unit: "kg", baseline });
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ difference: "0.25" });
  }
  expect(services.calculateYieldComparison.mock.calls).toEqual([
    ["u1", current, { unit: "kg", baseline: { kind: "manual", quantity: "2.5", unit: "g" } }],
    ["u1", current, { unit: "kg", baseline: { kind: "historical", plantingId: prior } }],
  ]);
});
