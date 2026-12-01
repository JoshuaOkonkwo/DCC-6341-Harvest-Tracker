import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../../src/middleware/errorHandler.js";

const { createOrganization, getOrganization, listOrganizations, updateOrganization } = vi.hoisted(
  () => ({
    createOrganization: vi.fn(),
    getOrganization: vi.fn(),
    listOrganizations: vi.fn(),
    updateOrganization: vi.fn(),
  }),
);

vi.mock("../../src/services/organizationService.js", () => ({
  createOrganization,
  getOrganization,
  listOrganizations,
  updateOrganization,
}));

const { removePicture, setPicture, startPictureUpload } = vi.hoisted(() => ({
  removePicture: vi.fn(),
  setPicture: vi.fn(),
  startPictureUpload: vi.fn(),
}));

vi.mock("../../src/services/organizationPictureService.js", () => ({
  removePicture,
  setPicture,
  startPictureUpload,
}));

const { getOrganizationMonth } = vi.hoisted(() => ({ getOrganizationMonth: vi.fn() }));
vi.mock("../../src/services/organizationMonthService.js", () => ({ getOrganizationMonth }));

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

  it("returns 400 for a member limit larger than the database can store", async () => {
    const res = await request(makeApp("u1"))
      .post("/api/v1/organizations")
      .send({ name: "Garden Club", organizationType: "standard", memberLimit: 2147483648 });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("memberLimit");
    expect(createOrganization).not.toHaveBeenCalled();
  });

  it("accepts a name of 75 characters and refuses one of 76", async () => {
    createOrganization.mockResolvedValue({ id: "o1" });

    const longest = await request(makeApp("u1"))
      .post("/api/v1/organizations")
      .send({ name: "a".repeat(75), organizationType: "standard" });
    const tooLong = await request(makeApp("u1"))
      .post("/api/v1/organizations")
      .send({ name: "a".repeat(76), organizationType: "standard" });

    expect(longest.status).toBe(201);
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.error).toContain("name");
    expect(createOrganization).toHaveBeenCalledTimes(1);
  });

  it("accepts the largest member limit the database can store", async () => {
    createOrganization.mockResolvedValue({ id: "o1" });

    const res = await request(makeApp("u1"))
      .post("/api/v1/organizations")
      .send({ name: "Garden Club", organizationType: "standard", memberLimit: 2147483647 });

    expect(res.status).toBe(201);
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
    ["a limit too large to store", ORG_ID, { memberLimit: 2147483648 }],
    ["an empty body", ORG_ID, {}],
    ["an empty name", ORG_ID, { name: "   " }],
    ["a name of 76 characters", ORG_ID, { name: "a".repeat(76) }],
    ["an invalid type", ORG_ID, { organizationType: "school" }],
    ["a colour that isn't a card colour", ORG_ID, { color: "#ff0000" }],
    ["unknown fields", ORG_ID, { memberLimit: 10, createdByUserId: "u2" }],
  ])("returns 400 for %s", async (_case, id, body) => {
    const res = await request(makeApp("u1")).patch(`/api/v1/organizations/${id}`).send(body);

    expect(res.status).toBe(400);
    expect(updateOrganization).not.toHaveBeenCalled();
  });

  it("accepts a name of 75 characters", async () => {
    updateOrganization.mockResolvedValue({ id: ORG_ID });

    const res = await request(makeApp("u1"))
      .patch(`/api/v1/organizations/${ORG_ID}`)
      .send({ name: "a".repeat(75) });

    expect(res.status).toBe(200);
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

describe("GET /api/v1/organizations", () => {
  beforeEach(() => {
    listOrganizations.mockReset();
  });

  it("returns 401 without an authenticated user", async () => {
    const res = await request(makeApp()).get("/api/v1/organizations");

    expect(res.status).toBe(401);
    expect(listOrganizations).not.toHaveBeenCalled();
  });

  it("lists the caller's organizations in the collection envelope", async () => {
    listOrganizations.mockResolvedValue({
      items: [{ id: ORG_ID, name: "Garden Club" }],
      next: null,
    });

    const res = await request(makeApp("u1")).get("/api/v1/organizations");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [{ id: ORG_ID, name: "Garden Club" }], nextCursor: null });
    expect(listOrganizations).toHaveBeenCalledWith("u1", { limit: 20, after: undefined });
  });

  it("passes the limit through and hands back an opaque cursor", async () => {
    listOrganizations.mockResolvedValue({
      items: [],
      next: { createdAt: "2026-10-22 17:01:34.123456+00", id: ORG_ID },
    });

    const res = await request(makeApp("u1")).get("/api/v1/organizations?limit=5");

    expect(res.status).toBe(200);
    expect(typeof res.body.nextCursor).toBe("string");
    expect(listOrganizations).toHaveBeenCalledWith("u1", { limit: 5, after: undefined });
  });

  it.each([
    ["a limit of zero", "limit=0"],
    ["a limit over 100", "limit=101"],
    ["a cursor that wasn't issued", "cursor=nonsense"],
  ])("returns 400 for %s", async (_case, query) => {
    const res = await request(makeApp("u1")).get(`/api/v1/organizations?${query}`);

    expect(res.status).toBe(400);
    expect(listOrganizations).not.toHaveBeenCalled();
  });
});

describe("GET /api/v1/organizations/:organizationId", () => {
  beforeEach(() => {
    getOrganization.mockReset();
  });

  it("returns 401 without an authenticated user", async () => {
    const res = await request(makeApp()).get(`/api/v1/organizations/${ORG_ID}`);

    expect(res.status).toBe(401);
    expect(getOrganization).not.toHaveBeenCalled();
  });

  it("returns 400 for a malformed id", async () => {
    const res = await request(makeApp("u1")).get("/api/v1/organizations/not-a-uuid");

    expect(res.status).toBe(400);
    expect(getOrganization).not.toHaveBeenCalled();
  });

  it("returns the organization for the authenticated user", async () => {
    getOrganization.mockResolvedValue({ id: ORG_ID, name: "Garden Club" });

    const res = await request(makeApp("u1")).get(`/api/v1/organizations/${ORG_ID}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: ORG_ID, name: "Garden Club" });
    expect(getOrganization).toHaveBeenCalledWith("u1", ORG_ID);
  });

  it("passes on the service's 404", async () => {
    getOrganization.mockRejectedValue(
      Object.assign(new Error("Organization not found."), { status: 404 }),
    );

    const res = await request(makeApp("u1")).get(`/api/v1/organizations/${ORG_ID}`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Organization not found." });
  });
});

describe("organization pictures", () => {
  const FILE_ID = "8ed216a7-27bb-4afe-a3eb-5b57b8fc3a32";
  const details = { filename: "banner.jpg", mediaType: "image/jpeg", byteSize: 2048 };

  beforeEach(() => {
    vi.clearAllMocks();
    startPictureUpload.mockResolvedValue({ storedFileId: FILE_ID, uploadUrl: "https://upload" });
    setPicture.mockResolvedValue({ id: ORG_ID });
    removePicture.mockResolvedValue({ id: ORG_ID });
  });

  it("starts an upload with the file's details", async () => {
    const res = await request(makeApp("u1"))
      .post(`/api/v1/organizations/${ORG_ID}/picture-uploads`)
      .send(details);

    expect(res.status).toBe(201);
    expect(startPictureUpload).toHaveBeenCalledWith("u1", ORG_ID, details);
  });

  it.each([
    ["a type that isn't a JPEG or PNG", { ...details, mediaType: "image/heic" }],
    ["an empty file", { ...details, byteSize: 0 }],
    ["unknown fields", { ...details, picture: "banner" }],
  ])("refuses an upload with %s", async (_case, body) => {
    const res = await request(makeApp("u1"))
      .post(`/api/v1/organizations/${ORG_ID}/picture-uploads`)
      .send(body);

    expect(res.status).toBe(400);
    expect(startPictureUpload).not.toHaveBeenCalled();
  });

  it.each(["banner", "logo"])("sets and removes the %s", async (picture) => {
    const set = await request(makeApp("u1"))
      .put(`/api/v1/organizations/${ORG_ID}/${picture}`)
      .send({ storedFileId: FILE_ID });
    const removed = await request(makeApp("u1")).delete(
      `/api/v1/organizations/${ORG_ID}/${picture}`,
    );

    expect([set.status, removed.status]).toEqual([200, 200]);
    expect(setPicture).toHaveBeenCalledWith("u1", ORG_ID, picture, FILE_ID);
    expect(removePicture).toHaveBeenCalledWith("u1", ORG_ID, picture);
  });

  it("refuses a picture that isn't a file id, and anything but a banner or logo", async () => {
    const badFile = await request(makeApp("u1"))
      .put(`/api/v1/organizations/${ORG_ID}/banner`)
      .send({ storedFileId: "nope" });
    const otherPicture = await request(makeApp("u1"))
      .put(`/api/v1/organizations/${ORG_ID}/avatar`)
      .send({ storedFileId: FILE_ID });

    expect(badFile.status).toBe(400);
    expect(otherPicture.status).toBe(404);
    expect(setPicture).not.toHaveBeenCalled();
  });

  it("needs a signed-in user", async () => {
    const res = await request(makeApp()).delete(`/api/v1/organizations/${ORG_ID}/logo`);

    expect(res.status).toBe(401);
  });
});

describe("GET /api/v1/organizations/:organizationId/this-month", () => {
  const USER_ID = "8ed216a7-27bb-4afe-a3eb-5b57b8fc3a32";
  const path = `/api/v1/organizations/${ORG_ID}/this-month`;

  beforeEach(() => {
    getOrganizationMonth.mockReset();
  });

  it("returns the counts in the caller's time zone", async () => {
    const month = { from: "2026-06-01", harvests: 2, observations: 5, plantings: 1 };
    getOrganizationMonth.mockResolvedValue(month);

    const res = await request(makeApp(USER_ID)).get(`${path}?timeZone=America/Chicago`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(month);
    expect(getOrganizationMonth).toHaveBeenCalledWith(USER_ID, ORG_ID, "America/Chicago");
  });

  it("rejects an unknown time zone", async () => {
    const res = await request(makeApp(USER_ID)).get(`${path}?timeZone=Mars/Olympus`);

    expect(res.status).toBe(400);
    expect(getOrganizationMonth).not.toHaveBeenCalled();
  });

  it("returns 401 without an authenticated user", async () => {
    const res = await request(makeApp()).get(path);

    expect(res.status).toBe(401);
  });
});
