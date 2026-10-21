import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../../src/middleware/errorHandler.js";

const { createOrganization } = vi.hoisted(() => ({ createOrganization: vi.fn() }));

vi.mock("../../src/services/organizationService.js", () => ({ createOrganization }));

import organizationsRouter from "../../src/routes/organizations.js";

// Builds a small app that fakes what the real auth middleware will do:
// set req.user when a user id is given, and leave it unset otherwise.
function makeApp(userId?: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (userId) {
      (req as unknown as { user: { id: string } }).user = { id: userId };
    }
    next();
  });
  app.use("/api/v1/organizations", organizationsRouter);
  app.use(errorHandler);
  return app;
}

describe("POST /api/v1/organizations", () => {
  beforeEach(() => {
    createOrganization.mockReset();
  });

  it("returns 401 without an authenticated user", async () => {
    const res = await request(makeApp()).post("/api/v1/organizations").send({});

    expect(res.status).toBe(401);
    expect(createOrganization).not.toHaveBeenCalled();
  });

  it("returns 400 for unknown fields", async () => {
    const res = await request(makeApp("u1"))
      .post("/api/v1/organizations")
      .send({ name: "Garden Club", organizationType: "standard", extra: true });

    expect(res.status).toBe(400);
    expect(createOrganization).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid organization type", async () => {
    const res = await request(makeApp("u1"))
      .post("/api/v1/organizations")
      .send({ name: "Garden Club", organizationType: "school" });

    expect(res.status).toBe(400);
  });

  it("creates the organization for the authenticated user", async () => {
    createOrganization.mockResolvedValue({ id: "o1", name: "Garden Club" });

    const res = await request(makeApp("u1"))
      .post("/api/v1/organizations")
      .send({ name: "Garden Club", organizationType: "standard" });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: "o1", name: "Garden Club" });
    expect(createOrganization).toHaveBeenCalledWith("u1", {
      name: "Garden Club",
      organizationType: "standard",
    });
  });

  it("ignores a user id sent in the request body", async () => {
    const res = await request(makeApp("u1"))
      .post("/api/v1/organizations")
      .send({ name: "Garden Club", organizationType: "standard", createdByUserId: "u2" });

    // Unknown fields are rejected, so the body can't override the verified user.
    expect(res.status).toBe(400);
    expect(createOrganization).not.toHaveBeenCalled();
  });
});
