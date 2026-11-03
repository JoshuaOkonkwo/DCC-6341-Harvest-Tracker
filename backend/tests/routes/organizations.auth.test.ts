import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getClaims } = vi.hoisted(() => ({ getClaims: vi.fn() }));

vi.mock("../../src/lib/supabase.js", () => ({ supabaseAdmin: { auth: { getClaims } } }));

import app from "../../src/app.js";

const ORG_ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

beforeEach(() => {
  getClaims.mockReset();
});

describe("organization endpoints require authentication", () => {
  it("rejects creating an organization without a token", async () => {
    const res = await request(app)
      .post("/api/v1/organizations")
      .send({ name: "Garden Club", organizationType: "standard" });

    expect(res.status).toBe(401);
  });

  it("rejects managing an organization without a token", async () => {
    const res = await request(app)
      .patch(`/api/v1/organizations/${ORG_ID}`)
      .send({ memberLimit: 10 });

    expect(res.status).toBe(401);
  });

  it("rejects listing organizations without a token", async () => {
    const res = await request(app).get("/api/v1/organizations");

    expect(res.status).toBe(401);
  });

  it("rejects reading an organization without a token", async () => {
    const res = await request(app).get(`/api/v1/organizations/${ORG_ID}`);

    expect(res.status).toBe(401);
  });

  it("rejects a request with an invalid token", async () => {
    getClaims.mockResolvedValue({ data: null, error: new Error("invalid JWT") });

    const res = await request(app)
      .post("/api/v1/organizations")
      .set("Authorization", "Bearer not-a-real-token")
      .send({ name: "Garden Club", organizationType: "standard" });

    expect(res.status).toBe(401);
  });

  it("lets a request with a valid token reach the organization routes", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } }, error: null });

    // An empty body fails validation, so this never reaches the database.
    const res = await request(app)
      .post("/api/v1/organizations")
      .set("Authorization", "Bearer good")
      .send({});

    expect(res.status).toBe(400);
  });
});
