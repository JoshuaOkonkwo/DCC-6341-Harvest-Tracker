import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

const ORG_ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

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

  it("rejects a request with an invalid token", async () => {
    const res = await request(app)
      .post("/api/v1/organizations")
      .set("Authorization", "Bearer not-a-real-token")
      .send({ name: "Garden Club", organizationType: "standard" });

    expect(res.status).toBe(401);
  });
});
