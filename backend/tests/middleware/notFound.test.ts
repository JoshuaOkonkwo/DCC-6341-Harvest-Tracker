import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

describe("notFound", () => {
  it("returns 404 with an error message for unknown routes", async () => {
    const res = await request(app).get("/does-not-exist");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found: GET /does-not-exist" });
  });
});
