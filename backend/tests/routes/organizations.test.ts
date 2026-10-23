import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../../src/middleware/errorHandler.js";

const { createOrganization, updateOrganization } = vi.hoisted(() => ({
  createOrganization: vi.fn(),
  updateOrganization: vi.fn(),
}));

vi.mock("../../src/services/organizationService.js", () => ({
  createOrganization,
  updateOrganization,
}));

import organizationsRouter from "../../src/routes/organizations.js";

const ORG_ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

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

  it("names the missing and invalid fields in the error message", async () => {
    const res = await request(makeApp("u1"))
      .post("/api/v1/organizations")
      .send({ organizationType: "school", memberLimit: 0 });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("name");
    expect(res.body.error).toContain("organizationType");
    expect(res.body.error).toContain("memberLimit");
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

describe("PATCH /api/v1/organizations/:organizationId", () => {
  beforeEach(() => {
    updateOrganization.mockReset();
  });

  it("returns 401 without an authenticated user", async () => {
    const res = await request(makeApp())
      .patch(`/api/v1/organizations/${ORG_ID}`)
      .send({ memberLimit: 10 });

    expect(res.status).toBe(401);
    expect(updateOrganization).not.toHaveBeenCalled();
  });

  it.each([
    ["a malformed id", "not-a-uuid", { memberLimit: 10 }],
    ["a limit of zero", ORG_ID, { memberLimit: 0 }],
    ["an empty body", ORG_ID, {}],
    ["an empty name", ORG_ID, { name: "   " }],
    ["an invalid type", ORG_ID, { organizationType: "school" }],
    ["unknown fields", ORG_ID, { memberLimit: 10, createdByUserId: "u2" }],
  ])("returns 400 for %s", async (_case, id, body) => {
    const res = await request(makeApp("u1")).patch(`/api/v1/organizations/${id}`).send(body);

    expect(res.status).toBe(400);
    expect(updateOrganization).not.toHaveBeenCalled();
  });

  it("names the invalid fields in the error message", async () => {
    const res = await request(makeApp("u1"))
      .patch(`/api/v1/organizations/${ORG_ID}`)
      .send({ organizationType: "school", memberLimit: 0 });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("organizationType");
    expect(res.body.error).toContain("memberLimit");
  });

  it("changes the settings for the authenticated user", async () => {
    updateOrganization.mockResolvedValue({ id: ORG_ID, name: "Renamed" });

    const res = await request(makeApp("u1"))
      .patch(`/api/v1/organizations/${ORG_ID}`)
      .send({ name: "Renamed", description: "New", isPublic: true, memberLimit: 10 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: ORG_ID, name: "Renamed" });
    expect(updateOrganization).toHaveBeenCalledWith("u1", ORG_ID, {
      name: "Renamed",
      description: "New",
      isPublic: true,
      memberLimit: 10,
    });
  });

  it("passes null through to clear the description and remove the limit", async () => {
    updateOrganization.mockResolvedValue({ id: ORG_ID });

    const res = await request(makeApp("u1"))
      .patch(`/api/v1/organizations/${ORG_ID}`)
      .send({ description: null, memberLimit: null });

    expect(res.status).toBe(200);
    expect(updateOrganization).toHaveBeenCalledWith("u1", ORG_ID, {
      description: null,
      memberLimit: null,
    });
  });
});
