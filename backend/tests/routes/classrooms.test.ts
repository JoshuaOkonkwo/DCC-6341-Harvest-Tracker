import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeCursor } from "../../src/lib/pagination.js";
import { errorHandler } from "../../src/middleware/errorHandler.js";

const services = vi.hoisted(() => ({
  createClassroom: vi.fn(),
  listOrganizationClassrooms: vi.fn(),
  getClassroom: vi.fn(),
  changeClassroom: vi.fn(),
  deleteClassroom: vi.fn(),
  listMembersOfClassroom: vi.fn(),
  listClassroomCandidatesFor: vi.fn(),
  addClassroomMembers: vi.fn(),
  removeClassroomMember: vi.fn(),
  listGardensOfClassroom: vi.fn(),
  addClassroomGardens: vi.fn(),
  takeGardenOffClassroom: vi.fn(),
}));

const inviteServices = vi.hoisted(() => ({
  createClassroomInvite: vi.fn(),
  listInvitesOfClassroom: vi.fn(),
  revokeClassroomInvite: vi.fn(),
}));

vi.mock("../../src/services/classroomService.js", () => services);
vi.mock("../../src/services/classroomInviteService.js", () => inviteServices);

import classroomsRouter from "../../src/routes/classrooms.js";

const ORG = "11111111-1111-4111-8111-111111111111";
const CLASS = "22222222-2222-4222-8222-222222222222";
const MEMBER = "33333333-3333-4333-8333-333333333333";
const GARDEN = "44444444-4444-4444-8444-444444444444";
const INVITE = "55555555-5555-4555-8555-555555555555";

// Fakes what the real auth middleware does: set req.user.
function makeApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as unknown as { user: { id: string } }).user = { id: "u1" };
    next();
  });
  app.use("/api/v1", classroomsRouter);
  app.use(errorHandler);
  return app;
}

beforeEach(() => {
  for (const service of [...Object.values(services), ...Object.values(inviteServices)]) {
    service.mockReset();
  }
});

describe("POST /organizations/:organizationId/classrooms", () => {
  it("creates a class with trimmed details", async () => {
    services.createClassroom.mockResolvedValue({ id: CLASS });

    const res = await request(makeApp())
      .post(`/api/v1/organizations/${ORG}/classrooms`)
      .send({ name: "  Biology ", sectionLabel: "Period 2", color: "teal" });

    expect(res.status).toBe(201);
    expect(services.createClassroom).toHaveBeenCalledWith("u1", ORG, {
      name: "Biology",
      sectionLabel: "Period 2",
      color: "teal",
    });
  });

  it.each([
    ["no name", {}],
    ["an empty name", { name: " " }],
    ["a name over 100 characters", { name: "x".repeat(101) }],
    ["a section over 50 characters", { name: "A", sectionLabel: "x".repeat(51) }],
    ["a description over 500 characters", { name: "A", description: "x".repeat(501) }],
    ["a colour that isn't offered", { name: "A", color: "neon" }],
    ["an unknown field", { name: "A", teacher: "me" }],
  ])("refuses %s", async (_case, body) => {
    const res = await request(makeApp()).post(`/api/v1/organizations/${ORG}/classrooms`).send(body);

    expect(res.status).toBe(400);
    expect(services.createClassroom).not.toHaveBeenCalled();
  });

  it("refuses an organization id that isn't a uuid", async () => {
    const res = await request(makeApp())
      .post("/api/v1/organizations/nope/classrooms")
      .send({ name: "A" });

    expect(res.status).toBe(400);
  });
});

describe("GET /organizations/:organizationId/classrooms", () => {
  it("lists my classes by default, and passes paging on", async () => {
    const after = { createdAt: "2026-11-12 17:00:00+00", id: CLASS };
    services.listOrganizationClassrooms.mockResolvedValue({ items: [{ id: CLASS }], next: null });

    const res = await request(makeApp())
      .get(`/api/v1/organizations/${ORG}/classrooms`)
      .query({ limit: "5", cursor: encodeCursor(after) });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [{ id: CLASS }], nextCursor: null });
    expect(services.listOrganizationClassrooms).toHaveBeenCalledWith("u1", ORG, {
      scope: "mine",
      limit: 5,
      after,
    });
  });

  it.each(["all", "archived"])("takes the %s scope", async (scope) => {
    services.listOrganizationClassrooms.mockResolvedValue({ items: [], next: null });

    await request(makeApp()).get(`/api/v1/organizations/${ORG}/classrooms`).query({ scope });

    expect(services.listOrganizationClassrooms.mock.calls[0]?.[2]).toMatchObject({ scope });
  });

  it("refuses an unknown scope", async () => {
    const res = await request(makeApp())
      .get(`/api/v1/organizations/${ORG}/classrooms`)
      .query({ scope: "everything" });

    expect(res.status).toBe(400);
  });
});

describe("PATCH /classrooms/:classroomId", () => {
  it("passes on the changes, including clearing the section", async () => {
    services.changeClassroom.mockResolvedValue({ id: CLASS });

    const res = await request(makeApp())
      .patch(`/api/v1/classrooms/${CLASS}`)
      .send({ sectionLabel: null, status: "archived" });

    expect(res.status).toBe(200);
    expect(services.changeClassroom).toHaveBeenCalledWith("u1", CLASS, {
      sectionLabel: null,
      status: "archived",
    });
  });

  it.each([
    ["nothing to change", {}],
    ["an unknown status", { status: "deleted" }],
    ["a name of null", { name: null }],
  ])("refuses %s", async (_case, body) => {
    const res = await request(makeApp()).patch(`/api/v1/classrooms/${CLASS}`).send(body);

    expect(res.status).toBe(400);
    expect(services.changeClassroom).not.toHaveBeenCalled();
  });
});

describe("DELETE /classrooms/:classroomId", () => {
  it("answers 204", async () => {
    services.deleteClassroom.mockResolvedValue(undefined);

    const res = await request(makeApp()).delete(`/api/v1/classrooms/${CLASS}`);

    expect(res.status).toBe(204);
    expect(services.deleteClassroom).toHaveBeenCalledWith("u1", CLASS);
  });
});

describe("class members", () => {
  it.each(["members", "candidates"])("needs a role to list %s", async (path) => {
    const res = await request(makeApp()).get(`/api/v1/classrooms/${CLASS}/${path}`);

    expect(res.status).toBe(400);
  });

  it("lists students with paging", async () => {
    services.listMembersOfClassroom.mockResolvedValue({ items: [], next: null });

    const res = await request(makeApp())
      .get(`/api/v1/classrooms/${CLASS}/members`)
      .query({ role: "student", limit: "10" });

    expect(res.status).toBe(200);
    expect(services.listMembersOfClassroom).toHaveBeenCalledWith("u1", CLASS, {
      role: "student",
      limit: 10,
      after: undefined,
    });
  });

  it("adds members", async () => {
    services.addClassroomMembers.mockResolvedValue({ added: 1 });

    const res = await request(makeApp())
      .post(`/api/v1/classrooms/${CLASS}/members`)
      .send({ role: "student", organizationMembershipIds: [MEMBER] });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ added: 1 });
  });

  it.each([
    ["no one", { role: "student", organizationMembershipIds: [] }],
    [
      "more than 100 people",
      { role: "student", organizationMembershipIds: Array(101).fill(MEMBER) },
    ],
    ["an id that isn't a uuid", { role: "student", organizationMembershipIds: ["nope"] }],
    ["an unknown role", { role: "teacher", organizationMembershipIds: [MEMBER] }],
  ])("refuses adding %s", async (_case, body) => {
    const res = await request(makeApp()).post(`/api/v1/classrooms/${CLASS}/members`).send(body);

    expect(res.status).toBe(400);
    expect(services.addClassroomMembers).not.toHaveBeenCalled();
  });

  it("removes a member", async () => {
    services.removeClassroomMember.mockResolvedValue(undefined);

    const res = await request(makeApp()).delete(`/api/v1/classroom-members/${MEMBER}`);

    expect(res.status).toBe(204);
    expect(services.removeClassroomMember).toHaveBeenCalledWith("u1", MEMBER);
  });
});

describe("class gardens", () => {
  it("lists them as one page", async () => {
    services.listGardensOfClassroom.mockResolvedValue([{ id: GARDEN }]);

    const res = await request(makeApp()).get(`/api/v1/classrooms/${CLASS}/gardens`);

    expect(res.body).toEqual({ items: [{ id: GARDEN }], nextCursor: null });
  });

  it("adds gardens", async () => {
    services.addClassroomGardens.mockResolvedValue(undefined);

    const res = await request(makeApp())
      .post(`/api/v1/classrooms/${CLASS}/gardens`)
      .send({ gardenIds: [GARDEN] });

    expect(res.status).toBe(204);
    expect(services.addClassroomGardens).toHaveBeenCalledWith("u1", CLASS, [GARDEN]);
  });

  it("refuses an empty list", async () => {
    const res = await request(makeApp())
      .post(`/api/v1/classrooms/${CLASS}/gardens`)
      .send({ gardenIds: [] });

    expect(res.status).toBe(400);
  });

  it("takes a garden off", async () => {
    services.takeGardenOffClassroom.mockResolvedValue(undefined);

    const res = await request(makeApp()).delete(`/api/v1/classrooms/${CLASS}/gardens/${GARDEN}`);

    expect(res.status).toBe(204);
    expect(services.takeGardenOffClassroom).toHaveBeenCalledWith("u1", CLASS, GARDEN);
  });
});

describe("class invites", () => {
  it("creates one with the chosen expiry and use limit", async () => {
    inviteServices.createClassroomInvite.mockResolvedValue({ id: INVITE, token: "ABCDEFGHJK" });

    const res = await request(makeApp())
      .post(`/api/v1/classrooms/${CLASS}/invites`)
      .send({ expiresIn: "30d", maxUses: 30 });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: INVITE, token: "ABCDEFGHJK" });
    expect(inviteServices.createClassroomInvite).toHaveBeenCalledWith("u1", CLASS, {
      expiresIn: "30d",
      maxUses: 30,
    });
  });

  it("creates one with the defaults from an empty body", async () => {
    inviteServices.createClassroomInvite.mockResolvedValue({ id: INVITE });

    const res = await request(makeApp()).post(`/api/v1/classrooms/${CLASS}/invites`).send({});

    expect(res.status).toBe(201);
    expect(inviteServices.createClassroomInvite).toHaveBeenCalledWith("u1", CLASS, {});
  });

  it.each([
    ["an unknown expiry", { expiresIn: "2d" }],
    ["a use limit of 0", { maxUses: 0 }],
    ["a use limit that isn't whole", { maxUses: 1.5 }],
    ["a role, which class codes don't have", { roleId: MEMBER }],
  ])("refuses %s", async (_case, body) => {
    const res = await request(makeApp()).post(`/api/v1/classrooms/${CLASS}/invites`).send(body);

    expect(res.status).toBe(400);
    expect(inviteServices.createClassroomInvite).not.toHaveBeenCalled();
  });

  it("lists them with paging", async () => {
    inviteServices.listInvitesOfClassroom.mockResolvedValue({
      items: [{ id: INVITE }],
      next: null,
    });

    const res = await request(makeApp())
      .get(`/api/v1/classrooms/${CLASS}/invites`)
      .query({ limit: "5" });

    expect(res.body).toEqual({ items: [{ id: INVITE }], nextCursor: null });
    expect(inviteServices.listInvitesOfClassroom).toHaveBeenCalledWith("u1", CLASS, {
      limit: 5,
      after: undefined,
      all: false,
    });
  });

  it("lists the revoked, expired, and used-up codes too with ?status=all", async () => {
    inviteServices.listInvitesOfClassroom.mockResolvedValue({ items: [], next: null });

    await request(makeApp()).get(`/api/v1/classrooms/${CLASS}/invites`).query({ status: "all" });

    expect(inviteServices.listInvitesOfClassroom).toHaveBeenCalledWith("u1", CLASS, {
      limit: 20,
      after: undefined,
      all: true,
    });
  });

  it("revokes one", async () => {
    inviteServices.revokeClassroomInvite.mockResolvedValue({ id: INVITE });

    const res = await request(makeApp()).delete(`/api/v1/classrooms/${CLASS}/invites/${INVITE}`);

    expect(res.status).toBe(204);
    expect(inviteServices.revokeClassroomInvite).toHaveBeenCalledWith("u1", CLASS, INVITE);
  });

  it("refuses an invite id that isn't a uuid", async () => {
    const res = await request(makeApp()).delete(`/api/v1/classrooms/${CLASS}/invites/nope`);

    expect(res.status).toBe(400);
    expect(inviteServices.revokeClassroomInvite).not.toHaveBeenCalled();
  });
});
