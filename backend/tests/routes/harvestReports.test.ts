import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import app from "../../src/app.js";
import { MAX_REPORT_BYTES } from "../../src/lib/harvestReportRows.js";
import { importHarvestReport } from "../../src/services/harvestReportService.js";

vi.mock("../../src/middleware/requireAuth.js", () => ({
  requireAuth: vi.fn((req, res, next) => {
    if (req.get("authorization") !== "Bearer reports-test")
      return res.status(401).json({ error: "Unauthorized" });
    req.user = { id: "test-user" };
    return next();
  }),
}));
vi.mock("../../src/services/harvestReportService.js", () => ({
  exportHarvestReport: vi.fn(),
  harvestReportAccess: vi.fn(),
  importHarvestReport: vi.fn(),
}));

const id = "0f4cbc58-ae91-4106-b0ba-1448ee789cea";
const route = "/api/v1/reports/harvests/import/preview";

describe("harvest reports API", () => {
  it.each([
    ["get", "/access"],
    ["get", "/export"],
    ["post", "/import/preview"],
    ["post", "/import/commit"],
  ] as const)("requires authentication for %s %s", async (method, endpoint) => {
    const response = await request(app)[method]("/api/v1/reports/harvests" + endpoint);
    expect(response.status).toBe(401);
  });

  it("forwards the unmodified file bytes to preview", async () => {
    const body = Buffer.from("col1,col2\r\n1,2\r\n");
    vi.mocked(importHarvestReport).mockResolvedValue({
      gardenName: "Garden",
      gardenId: null,
      incoming: { beds: 1, plantings: 1, harvests: 1 },
      removed: { beds: 0, plantings: 0, harvests: 0, observations: 0, photos: 0 },
      confirmation: null,
      errors: [],
    });
    const response = await request(app)
      .post(route)
      .query({ mode: "replace", gardenId: id, format: "csv" })
      .set("Authorization", "Bearer reports-test")
      .set("Content-Type", "text/csv")
      .send(body);
    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(importHarvestReport).toHaveBeenCalledWith(
      "test-user",
      { mode: "replace", gardenId: id, format: "csv" },
      body,
      false,
    );
  });

  it("rejects a mismatched content type and oversized upload", async () => {
    const uploader = () =>
      request(app)
        .post(route)
        .query({ mode: "replace", gardenId: id, format: "csv" })
        .set("Authorization", "Bearer reports-test");
    const wrongType = await uploader()
      .set("Content-Type", "application/octet-stream")
      .send(Buffer.from("file"));
    expect(wrongType.status).toBe(415);
    const tooLarge = await uploader()
      .set("Content-Type", "text/csv")
      .send(Buffer.alloc(MAX_REPORT_BYTES + 1));
    expect(tooLarge.status).toBe(413);
  });
});
