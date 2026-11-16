import request from "supertest";
import { AuthRetryableFetchError } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  getClaims: vi.fn(),
  getStatistics: vi.fn(),
  listStatisticsChoices: vi.fn(),
}));
vi.mock("../../src/lib/supabase.js", () => ({
  supabaseAdmin: { auth: { getClaims: mocks.getClaims } },
}));
vi.mock("../../src/services/statisticsService.js", () => ({
  getStatistics: mocks.getStatistics,
  listStatisticsChoices: mocks.listStatisticsChoices,
}));
import app from "../../src/app.js";
const query = { from: "2026-01-01", to: "2026-01-30" };
const id = "00000000-0000-4000-8000-000000000001";
beforeEach(() => {
  vi.resetAllMocks();
  mocks.getClaims.mockResolvedValue({ data: { claims: { sub: id } }, error: null });
  mocks.getStatistics.mockResolvedValue({ series: [] });
  mocks.listStatisticsChoices.mockResolvedValue({ items: [], nextCursor: null });
});
it.each(["gardens", "crops", "plantings", "growth", "harvests"])("protects %s", async (kind) => {
  expect((await request(app).get(`/api/v1/statistics/${kind}`).query(query)).status).toBe(401);
  expect(mocks.getStatistics).not.toHaveBeenCalled();
  expect(mocks.listStatisticsChoices).not.toHaveBeenCalled();
});
it("uses the verified identity and validates chart filters", async () => {
  const result = await request(app)
    .get("/api/v1/statistics/growth")
    .set("Authorization", "Bearer token")
    .query({ ...query, plantingIds: id, metric: "height", unit: "cm" });
  expect(result.status).toBe(200);
  expect(result.headers["cache-control"]).toBe("no-store");
  expect(mocks.getStatistics).toHaveBeenCalledWith(id, "growth", {
    ...query,
    timeZone: "UTC",
    plantingIds: [id],
    metric: "height",
    unit: "cm",
  });
});
it.each([
  { from: "2026-02-30" },
  { timeZone: "nope" },
  { plantingIds: `${id},${id}` },
  { plantingIds: "nope" },
  { gardenId: "nope" },
  { to: "2099-01-01" },
  { unit: ["cm", "kg"] },
  { plantingIds: [1, 2] },
])("rejects malformed chart input %j", async (extra) => {
  const response = await request(app)
    .get("/api/v1/statistics/harvests")
    .set("Authorization", "Bearer token")
    .query({ ...query, ...extra });
  expect(response.status).toBe(400);
  expect(mocks.getStatistics).not.toHaveBeenCalled();
});
it("validates and passes selector pagination and search", async () => {
  const response = await request(app)
    .get("/api/v1/statistics/plantings")
    .set("Authorization", "Bearer token")
    .query({ gardenId: id, crop: "basil", q: "Roma", limit: 10, cursor: "opaque" });
  expect(response.status).toBe(200);
  expect(mocks.listStatisticsChoices).toHaveBeenCalledWith(
    id,
    "plantings",
    { gardenId: id, crop: "basil" },
    { q: "Roma", limit: 10, cursor: "opaque" },
  );
});
it("reports dependency outages as 503 rather than expired sessions", async () => {
  mocks.getClaims.mockResolvedValue({
    data: null,
    error: new AuthRetryableFetchError("offline", 503),
  });
  expect(
    (
      await request(app)
        .get("/api/v1/statistics/harvests")
        .set("Authorization", "Bearer token")
        .query(query)
    ).status,
  ).toBe(503);
  expect(mocks.getStatistics).not.toHaveBeenCalled();
});
it("preserves hidden-resource errors and sanitizes unexpected failures", async () => {
  mocks.getStatistics.mockRejectedValueOnce(
    Object.assign(new Error("Garden not found."), { status: 404 }),
  );
  expect(
    (
      await request(app)
        .get("/api/v1/statistics/harvests")
        .set("Authorization", "Bearer token")
        .query(query)
    ).status,
  ).toBe(404);
  mocks.getStatistics.mockRejectedValueOnce(new Error("private SQL"));
  const result = await request(app)
    .get("/api/v1/statistics/harvests")
    .set("Authorization", "Bearer token")
    .query(query);
  expect(result.status).toBe(500);
  expect(result.body).toEqual({ error: "Internal server error" });
});
