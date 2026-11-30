import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeCursor } from "../../src/lib/pagination.js";
import { errorHandler } from "../../src/middleware/errorHandler.js";

const services = vi.hoisted(() => ({
  listOrganizationMembers: vi.fn(),
  changeMemberRole: vi.fn(),
  removeMember: vi.fn(),
  reinstateMember: vi.fn(),
  createOrganizationInvite: vi.fn(),
  listOrganizationInvites: vi.fn(),
  revokeOrganizationInvite: vi.fn(),
  lookUpOrganizationInvite: vi.fn(),
  redeemOrganizationInvite: vi.fn(),
  leaveOrganization: vi.fn(),
  transferOwnership: vi.fn(),
  listGardenRoleAccess: vi.fn(),
  setGardenRoleAccess: vi.fn(),
  removeGardenRoleAccess: vi.fn(),
  listGardenOverrides: vi.fn(),
  setGardenOverride: vi.fn(),
  removeGardenOverride: vi.fn(),
  listOrganizationRoles: vi.fn(),
}));

vi.mock("../../src/services/organizationMemberService.js", () => ({
  listOrganizationMembers: services.listOrganizationMembers,
  changeMemberRole: services.changeMemberRole,
  removeMember: services.removeMember,
  reinstateMember: services.reinstateMember,
  leaveOrganization: services.leaveOrganization,
  transferOwnership: services.transferOwnership,
}));
vi.mock("../../src/services/organizationInviteService.js", () => ({
  createOrganizationInvite: services.createOrganizationInvite,
  listOrganizationInvites: services.listOrganizationInvites,
  revokeOrganizationInvite: services.revokeOrganizationInvite,
  lookUpOrganizationInvite: services.lookUpOrganizationInvite,
  redeemOrganizationInvite: services.redeemOrganizationInvite,
}));
vi.mock("../../src/services/organizationRoleService.js", () => ({
  listOrganizationRoles: services.listOrganizationRoles,
}));
vi.mock("../../src/services/gardenPermissionService.js", () => ({
  listGardenOverrides: services.listGardenOverrides,
  setGardenOverride: services.setGardenOverride,
  removeGardenOverride: services.removeGardenOverride,
  listGardenRoleAccess: services.listGardenRoleAccess,
  setGardenRoleAccess: services.setGardenRoleAccess,
  removeGardenRoleAccess: services.removeGardenRoleAccess,
}));

import organizationAccessRouter from "../../src/routes/organizationAccess.js";

const ORG = "11111111-1111-4111-8111-111111111111";
const MEMBERSHIP = "22222222-2222-4222-8222-222222222222";
const INVITE = "33333333-3333-4333-8333-333333333333";
const GARDEN = "44444444-4444-4444-8444-444444444444";
const ROLE = "55555555-5555-4555-8555-555555555555";

// Fakes what the real auth middleware will do: set req.user when a user id is given.
function makeApp(userId?: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (userId) (req as unknown as { user: { id: string } }).user = { id: userId };
    next();
  });
  app.use("/api/v1", organizationAccessRouter);
  app.use(errorHandler);
  return app;
}

beforeEach(() => {
  for (const service of Object.values(services)) service.mockReset();
});

describe("authentication", () => {
  it.each([
    ["get", `/api/v1/organizations/${ORG}/members`],
    ["patch", `/api/v1/organization-members/${MEMBERSHIP}`],
    ["delete", `/api/v1/organization-members/${MEMBERSHIP}`],
    ["post", `/api/v1/organizations/${ORG}/invites`],
    ["get", `/api/v1/organizations/${ORG}/invites`],
    ["get", `/api/v1/organizations/${ORG}/roles`],
    ["delete", `/api/v1/organization-invites/${INVITE}`],
    ["get", `/api/v1/gardens/${GARDEN}/permissions`],
    ["put", `/api/v1/gardens/${GARDEN}/permissions/${MEMBERSHIP}`],
    ["delete", `/api/v1/gardens/${GARDEN}/permissions/${MEMBERSHIP}`],
  ] as const)("%s %s needs a signed-in user", async (method, path) => {
    const res = await request(makeApp())[method](path).send({});

    expect(res.status).toBe(401);
    for (const service of Object.values(services)) expect(service).not.toHaveBeenCalled();
  });
});

describe("GET /organizations/:organizationId/members", () => {
  it("passes the limit and decoded cursor on, and encodes the next cursor", async () => {
    const after = { createdAt: "2026-10-22 17:00:00+00", id: MEMBERSHIP };
    const next = { createdAt: "2026-10-22 18:00:00+00", id: INVITE };
    services.listOrganizationMembers.mockResolvedValue({ items: [{ membershipId: "m1" }], next });

    const res = await request(makeApp("u1"))
      .get(`/api/v1/organizations/${ORG}/members`)
      .query({ limit: "5", cursor: encodeCursor(after) });

    expect(res.status).toBe(200);
    expect(services.listOrganizationMembers).toHaveBeenCalledWith("u1", ORG, { limit: 5, after });
    expect(res.body).toEqual({ items: [{ membershipId: "m1" }], nextCursor: encodeCursor(next) });
  });

  it("returns a null nextCursor on the last page and defaults the limit", async () => {
    services.listOrganizationMembers.mockResolvedValue({ items: [], next: null });

    const res = await request(makeApp("u1")).get(`/api/v1/organizations/${ORG}/members`);

    expect(res.body).toEqual({ items: [], nextCursor: null });
    expect(services.listOrganizationMembers).toHaveBeenCalledWith("u1", ORG, {
      limit: 20,
      after: undefined,
    });
  });

  it("can ask for removed members", async () => {
    services.listOrganizationMembers.mockResolvedValue({ items: [], next: null });

    await request(makeApp("u1"))
      .get(`/api/v1/organizations/${ORG}/members`)
      .query({ status: "removed" });

    expect(services.listOrganizationMembers).toHaveBeenCalledWith("u1", ORG, {
      limit: 20,
      after: undefined,
      status: "removed",
    });
  });

  it.each([
    ["an invalid organization id", "/api/v1/organizations/nope/members", {}],
    ["a limit that is too big", `/api/v1/organizations/${ORG}/members`, { limit: "500" }],
    ["a cursor that makes no sense", `/api/v1/organizations/${ORG}/members`, { cursor: "garbage" }],
    ["a status that isn't offered", `/api/v1/organizations/${ORG}/members`, { status: "active" }],
  ])("returns 400 for %s", async (_name, path, query) => {
    const res = await request(makeApp("u1")).get(path).query(query);

    expect(res.status).toBe(400);
    expect(services.listOrganizationMembers).not.toHaveBeenCalled();
  });

  it("passes the service's status and message through", async () => {
    services.listOrganizationMembers.mockRejectedValue(
      Object.assign(new Error("Organization not found."), { status: 404 }),
    );

    const res = await request(makeApp("u1")).get(`/api/v1/organizations/${ORG}/members`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Organization not found." });
  });
});

describe("PATCH /organization-members/:membershipId", () => {
  it("changes a member's role", async () => {
    services.changeMemberRole.mockResolvedValue({ id: MEMBERSHIP, roleName: "Contributor" });

    const res = await request(makeApp("u1"))
      .patch(`/api/v1/organization-members/${MEMBERSHIP}`)
      .send({ roleId: ROLE });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: MEMBERSHIP, roleName: "Contributor" });
    expect(services.changeMemberRole).toHaveBeenCalledWith("u1", MEMBERSHIP, ROLE);
  });

  it("reinstates a removed member", async () => {
    services.reinstateMember.mockResolvedValue({ id: MEMBERSHIP, status: "active" });

    const res = await request(makeApp("u1"))
      .patch(`/api/v1/organization-members/${MEMBERSHIP}`)
      .send({ status: "active" });

    expect(res.status).toBe(200);
    expect(services.reinstateMember).toHaveBeenCalledWith("u1", MEMBERSHIP);
    expect(services.changeMemberRole).not.toHaveBeenCalled();
  });

  it.each([
    ["an empty body", {}],
    ["both fields at once", { roleId: ROLE, status: "active" }],
    ["a status other than active", { status: "removed" }],
    ["a role id that isn't a uuid", { roleId: "Manager" }],
    ["unknown fields", { roleId: ROLE, userId: "u2" }],
  ])("returns 400 for %s", async (_name, body) => {
    const res = await request(makeApp("u1"))
      .patch(`/api/v1/organization-members/${MEMBERSHIP}`)
      .send(body);

    expect(res.status).toBe(400);
    expect(services.changeMemberRole).not.toHaveBeenCalled();
    expect(services.reinstateMember).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid membership id", async () => {
    const res = await request(makeApp("u1"))
      .patch("/api/v1/organization-members/nope")
      .send({ roleId: ROLE });

    expect(res.status).toBe(400);
  });
});

describe("DELETE /organization-members/:membershipId", () => {
  it("removes the member and returns 204", async () => {
    services.removeMember.mockResolvedValue({ id: MEMBERSHIP, status: "removed" });

    const res = await request(makeApp("u1")).delete(`/api/v1/organization-members/${MEMBERSHIP}`);

    expect(res.status).toBe(204);
    expect(services.removeMember).toHaveBeenCalledWith("u1", MEMBERSHIP);
  });

  it("passes a last-manager conflict through", async () => {
    services.removeMember.mockRejectedValue(
      Object.assign(new Error("An organization needs at least one manager."), { status: 409 }),
    );

    const res = await request(makeApp("u1")).delete(`/api/v1/organization-members/${MEMBERSHIP}`);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "An organization needs at least one manager." });
  });
});

describe("invites", () => {
  it("POST creates an invite and returns 201", async () => {
    services.createOrganizationInvite.mockResolvedValue({ id: INVITE, token: "ABCDEFGH23" });

    const res = await request(makeApp("u1"))
      .post(`/api/v1/organizations/${ORG}/invites`)
      .send({ roleId: ROLE, expiresIn: "30d", maxUses: 4 });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: INVITE, token: "ABCDEFGH23" });
    expect(services.createOrganizationInvite).toHaveBeenCalledWith("u1", ORG, {
      resourceRoleId: ROLE,
      expiresIn: "30d",
      maxUses: 4,
    });
  });

  it("POST only needs a role", async () => {
    services.createOrganizationInvite.mockResolvedValue({ id: INVITE });

    await request(makeApp("u1"))
      .post(`/api/v1/organizations/${ORG}/invites`)
      .send({ roleId: ROLE });

    expect(services.createOrganizationInvite).toHaveBeenCalledWith("u1", ORG, {
      resourceRoleId: ROLE,
      expiresIn: undefined,
      maxUses: undefined,
    });
  });

  it.each([
    ["no role", {}],
    ["an expiry that isn't offered", { roleId: ROLE, expiresIn: "2d" }],
    ["max uses of zero", { roleId: ROLE, maxUses: 0 }],
    ["a fractional max uses", { roleId: ROLE, maxUses: 1.5 }],
    ["unknown fields", { roleId: ROLE, token: "MINE" }],
  ])("POST returns 400 for %s", async (_name, body) => {
    const res = await request(makeApp("u1"))
      .post(`/api/v1/organizations/${ORG}/invites`)
      .send(body);

    expect(res.status).toBe(400);
    expect(services.createOrganizationInvite).not.toHaveBeenCalled();
  });

  it("GET lists invites with a cursor", async () => {
    services.listOrganizationInvites.mockResolvedValue({ items: [{ id: INVITE }], next: null });

    const res = await request(makeApp("u1")).get(`/api/v1/organizations/${ORG}/invites`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [{ id: INVITE }], nextCursor: null });
    expect(services.listOrganizationInvites).toHaveBeenCalledWith("u1", ORG, {
      limit: 20,
      after: undefined,
      all: false,
    });
  });

  it("GET lists revoked, expired, and used-up invites too with ?status=all", async () => {
    services.listOrganizationInvites.mockResolvedValue({ items: [], next: null });

    await request(makeApp("u1"))
      .get(`/api/v1/organizations/${ORG}/invites`)
      .query({ status: "all" });

    expect(services.listOrganizationInvites).toHaveBeenCalledWith("u1", ORG, {
      limit: 20,
      after: undefined,
      all: true,
    });
  });

  it("GET refuses an unknown invite status", async () => {
    const res = await request(makeApp("u1"))
      .get(`/api/v1/organizations/${ORG}/invites`)
      .query({ status: "revoked" });

    expect(res.status).toBe(400);
    expect(services.listOrganizationInvites).not.toHaveBeenCalled();
  });

  it("DELETE revokes the invite and returns 204", async () => {
    services.revokeOrganizationInvite.mockResolvedValue({ id: INVITE });

    const res = await request(makeApp("u1")).delete(`/api/v1/organization-invites/${INVITE}`);

    expect(res.status).toBe(204);
    expect(services.revokeOrganizationInvite).toHaveBeenCalledWith("u1", INVITE);
  });

  it("DELETE returns 400 for an invalid invite id", async () => {
    const res = await request(makeApp("u1")).delete("/api/v1/organization-invites/nope");

    expect(res.status).toBe(400);
  });
});

describe("garden permissions", () => {
  it("GET lists the overrides", async () => {
    services.listGardenOverrides.mockResolvedValue([{ membershipId: MEMBERSHIP }]);

    const res = await request(makeApp("u1")).get(`/api/v1/gardens/${GARDEN}/permissions`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [{ membershipId: MEMBERSHIP }], nextCursor: null });
    expect(services.listGardenOverrides).toHaveBeenCalledWith("u1", GARDEN);
  });

  it("PUT sets an override", async () => {
    services.setGardenOverride.mockResolvedValue({ membershipId: MEMBERSHIP, roleName: "Viewer" });

    const res = await request(makeApp("u1"))
      .put(`/api/v1/gardens/${GARDEN}/permissions/${MEMBERSHIP}`)
      .send({ roleId: ROLE });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ membershipId: MEMBERSHIP, roleName: "Viewer" });
    expect(services.setGardenOverride).toHaveBeenCalledWith("u1", GARDEN, MEMBERSHIP, ROLE);
  });

  it("PUT takes a null role, for no access", async () => {
    services.setGardenOverride.mockResolvedValue({ membershipId: MEMBERSHIP, roleName: null });

    const res = await request(makeApp("u1"))
      .put(`/api/v1/gardens/${GARDEN}/permissions/${MEMBERSHIP}`)
      .send({ roleId: null });

    expect(res.status).toBe(200);
    expect(services.setGardenOverride).toHaveBeenCalledWith("u1", GARDEN, MEMBERSHIP, null);
  });

  it.each([
    ["no role", {}],
    ["a role id that isn't a uuid", { roleId: "Viewer" }],
    ["unknown fields", { roleId: ROLE, gardenId: GARDEN }],
  ])("PUT returns 400 for %s", async (_name, body) => {
    const res = await request(makeApp("u1"))
      .put(`/api/v1/gardens/${GARDEN}/permissions/${MEMBERSHIP}`)
      .send(body);

    expect(res.status).toBe(400);
    expect(services.setGardenOverride).not.toHaveBeenCalled();
  });

  it("DELETE removes an override and returns 204", async () => {
    services.removeGardenOverride.mockResolvedValue(undefined);

    const res = await request(makeApp("u1")).delete(
      `/api/v1/gardens/${GARDEN}/permissions/${MEMBERSHIP}`,
    );

    expect(res.status).toBe(204);
    expect(services.removeGardenOverride).toHaveBeenCalledWith("u1", GARDEN, MEMBERSHIP);
  });

  it("returns 400 for invalid ids", async () => {
    const res = await request(makeApp("u1")).delete(
      `/api/v1/gardens/nope/permissions/${MEMBERSHIP}`,
    );

    expect(res.status).toBe(400);
    expect(services.removeGardenOverride).not.toHaveBeenCalled();
  });
});

describe("GET /organizations/:organizationId/roles", () => {
  it("lists the roles that can be chosen", async () => {
    services.listOrganizationRoles.mockResolvedValue([
      { id: ROLE, name: "Viewer", description: "Can view", kind: "membership" },
    ]);

    const res = await request(makeApp("u1")).get(`/api/v1/organizations/${ORG}/roles`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      items: [{ id: ROLE, name: "Viewer", description: "Can view", kind: "membership" }],
      nextCursor: null,
    });
    expect(services.listOrganizationRoles).toHaveBeenCalledWith("u1", ORG);
  });

  it("returns 400 for an invalid organization id", async () => {
    const res = await request(makeApp("u1")).get("/api/v1/organizations/nope/roles");

    expect(res.status).toBe(400);
    expect(services.listOrganizationRoles).not.toHaveBeenCalled();
  });

  it("passes the service's status through", async () => {
    services.listOrganizationRoles.mockRejectedValue(
      Object.assign(new Error("Only members who manage the organization can see its roles."), {
        status: 403,
      }),
    );

    const res = await request(makeApp("u1")).get(`/api/v1/organizations/${ORG}/roles`);

    expect(res.status).toBe(403);
  });
});

describe("joining and leaving", () => {
  const USER = "66666666-6666-4666-8666-666666666666";
  const membership = { id: MEMBERSHIP, organizationId: ORG, status: "active" };

  it("looks up an invite without joining", async () => {
    const found = { organizationId: ORG, organizationName: "Garden Club", alreadyMember: false };
    services.lookUpOrganizationInvite.mockResolvedValue(found);

    const res = await request(makeApp(USER))
      .post("/api/v1/organization-invites/lookup")
      .send({ token: " abcd-efgh23 " });

    expect(res.status).toBe(200);
    expect(res.body).toEqual(found);
    expect(services.lookUpOrganizationInvite).toHaveBeenCalledWith(USER, "abcd-efgh23");
    expect(services.redeemOrganizationInvite).not.toHaveBeenCalled();
  });

  it("answers 201 to someone who joined", async () => {
    services.redeemOrganizationInvite.mockResolvedValue({ membership, joined: true });

    const res = await request(makeApp(USER))
      .post("/api/v1/organization-invites/redeem")
      .send({ token: "ABCDEFGH23" });

    expect(res.status).toBe(201);
    expect(res.body).toEqual(membership);
  });

  it("answers 200 to someone who was already a member", async () => {
    services.redeemOrganizationInvite.mockResolvedValue({ membership, joined: false });

    const res = await request(makeApp(USER))
      .post("/api/v1/organization-invites/redeem")
      .send({ token: "ABCDEFGH23" });

    expect(res.status).toBe(200);
  });

  it.each([
    ["no code", {}],
    ["an empty code", { token: "   " }],
    ["a code that isn't text", { token: 7 }],
    ["a code that is far too long", { token: "A".repeat(65) }],
    ["an unknown field", { token: "ABCDEFGH23", roleId: ROLE }],
  ])("refuses %s", async (_name, body) => {
    for (const path of ["lookup", "redeem"]) {
      const res = await request(makeApp(USER))
        .post(`/api/v1/organization-invites/${path}`)
        .send(body);

      expect(res.status).toBe(400);
    }
    expect(services.lookUpOrganizationInvite).not.toHaveBeenCalled();
    expect(services.redeemOrganizationInvite).not.toHaveBeenCalled();
  });

  it("passes on a rate limit", async () => {
    services.redeemOrganizationInvite.mockRejectedValue(
      Object.assign(new Error("Too many tries. Wait a minute and try again."), { status: 429 }),
    );

    const res = await request(makeApp(USER))
      .post("/api/v1/organization-invites/redeem")
      .send({ token: "ABCDEFGH23" });

    expect(res.status).toBe(429);
    expect(res.body.error).toBe("Too many tries. Wait a minute and try again.");
  });

  it("leaves the organization", async () => {
    services.leaveOrganization.mockResolvedValue(undefined);

    const res = await request(makeApp(USER)).delete(`/api/v1/organizations/${ORG}/membership`);

    expect(res.status).toBe(204);
    expect(services.leaveOrganization).toHaveBeenCalledWith(USER, ORG);
  });

  it("refuses an invalid organization id when leaving", async () => {
    const res = await request(makeApp(USER)).delete("/api/v1/organizations/nope/membership");

    expect(res.status).toBe(400);
    expect(services.leaveOrganization).not.toHaveBeenCalled();
  });
});

describe("ownership and garden access by role", () => {
  const USER = "66666666-6666-4666-8666-666666666666";

  it("transfers ownership to a member", async () => {
    services.transferOwnership.mockResolvedValue({ id: MEMBERSHIP, roleName: "Manager" });

    const res = await request(makeApp(USER))
      .post(`/api/v1/organizations/${ORG}/transfer-ownership`)
      .send({ membershipId: MEMBERSHIP });

    expect(res.status).toBe(200);
    expect(services.transferOwnership).toHaveBeenCalledWith(USER, ORG, MEMBERSHIP);
  });

  it.each([
    ["no member", {}],
    ["a member id that isn't a uuid", { membershipId: "nope" }],
    ["an unknown field", { membershipId: MEMBERSHIP, roleId: ROLE }],
  ])("refuses a transfer with %s", async (_name, body) => {
    const res = await request(makeApp(USER))
      .post(`/api/v1/organizations/${ORG}/transfer-ownership`)
      .send(body);

    expect(res.status).toBe(400);
    expect(services.transferOwnership).not.toHaveBeenCalled();
  });

  it("lists what each role gets on a garden, in one page", async () => {
    const access = [{ roleId: ROLE, roleName: "Viewer", override: null, canChange: true }];
    services.listGardenRoleAccess.mockResolvedValue(access);

    const res = await request(makeApp(USER)).get(`/api/v1/gardens/${GARDEN}/role-access`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: access, nextCursor: null });
  });

  it("sets a role's access on a garden, with null for no access", async () => {
    services.setGardenRoleAccess.mockResolvedValue({ roleId: ROLE });

    const res = await request(makeApp(USER))
      .put(`/api/v1/gardens/${GARDEN}/role-access/${ROLE}`)
      .send({ accessRoleId: null });

    expect(res.status).toBe(200);
    expect(services.setGardenRoleAccess).toHaveBeenCalledWith(USER, GARDEN, ROLE, null);
  });

  it.each([
    ["nothing", {}],
    ["an access role that isn't a uuid", { accessRoleId: "Viewer" }],
  ])("refuses setting a role's access with %s", async (_name, body) => {
    const res = await request(makeApp(USER))
      .put(`/api/v1/gardens/${GARDEN}/role-access/${ROLE}`)
      .send(body);

    expect(res.status).toBe(400);
    expect(services.setGardenRoleAccess).not.toHaveBeenCalled();
  });

  it("removes a role's override on a garden", async () => {
    services.removeGardenRoleAccess.mockResolvedValue(undefined);

    const res = await request(makeApp(USER)).delete(
      `/api/v1/gardens/${GARDEN}/role-access/${ROLE}`,
    );

    expect(res.status).toBe(204);
    expect(services.removeGardenRoleAccess).toHaveBeenCalledWith(USER, GARDEN, ROLE);
  });
});
