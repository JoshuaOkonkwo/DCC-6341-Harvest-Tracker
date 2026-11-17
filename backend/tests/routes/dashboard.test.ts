import request from "supertest";
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ getClaims: vi.fn(), dashboard: vi.fn() }));
vi.mock("../../src/lib/supabase.js", () => ({
  supabaseAdmin: { auth: { getClaims: mocks.getClaims } },
}));
vi.mock("../../src/services/dashboardService.js", () => ({ getDashboardSummary: mocks.dashboard }));
import app from "../../src/app.js";
beforeEach(() => {
  vi.resetAllMocks();
  mocks.getClaims.mockResolvedValue({ data: { claims: { sub: "caller" } }, error: null });
  mocks.dashboard.mockResolvedValue({ gardenCount: 0 });
});
it("uses the verified identity and defaults to UTC", async () => {
  const result = await request(app).get("/api/v1/dashboard").set("Authorization", "Bearer token");
  expect(result.status).toBe(200);
  expect(result.headers["cache-control"]).toBe("no-store");
  expect(mocks.dashboard).toHaveBeenCalledWith("caller", "UTC");
});
it("requires authentication", async () => {
  expect((await request(app).get("/api/v1/dashboard")).status).toBe(401);
  expect(mocks.dashboard).not.toHaveBeenCalled();
});
it.each(["invalid-zone", ["UTC", "UTC"]])("rejects invalid time zones %s", async (timeZone) => {
  const result = await request(app)
    .get("/api/v1/dashboard")
    .query({ timeZone })
    .set("Authorization", "Bearer token");
  expect(result.status).toBe(400);
  expect(mocks.dashboard).not.toHaveBeenCalled();
});
it("forwards unexpected failures to the error handler", async () => {
  mocks.dashboard.mockRejectedValue(new Error("private details"));
  const result = await request(app).get("/api/v1/dashboard").set("Authorization", "Bearer token");
  expect(result.status).toBe(500);
  expect(result.body).toEqual({ error: "Internal server error" });
});

it("passes a validated time zone and returns populated harvest cards unchanged", async () => {
  const summary = {
    gardenCount: 1,
    todayHarvests: [{ cropName: "Basil", quantity: 0.3, unit: "kg" }],
    weeklyYield: [{ quantity: 0.8, unit: "kg" }],
  };
  mocks.dashboard.mockResolvedValue(summary);
  const result = await request(app)
    .get("/api/v1/dashboard")
    .query({ timeZone: "America/New_York" })
    .set("Authorization", "Bearer token");
  expect(result.status).toBe(200);
  expect(result.body).toEqual(summary);
  expect(mocks.dashboard).toHaveBeenCalledWith("caller", "America/New_York");
});
