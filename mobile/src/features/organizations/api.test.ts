import { apiRequest } from "@/lib/api";

import {
  changeMemberRole,
  createInvite,
  listInvites,
  listMembers,
  listRoles,
  reinstateMember,
  removeMember,
  revokeInvite,
} from "./api";

jest.mock("@/lib/api");
const request = jest.mocked(apiRequest);

beforeEach(() => {
  jest.clearAllMocks();
  request.mockResolvedValue({ items: [], nextCursor: null });
});

describe("members", () => {
  it("lists an organization's members, a page at a time", async () => {
    await listMembers("o1", { cursor: "c1" });

    expect(request).toHaveBeenCalledWith("/organizations/o1/members", {
      query: { cursor: "c1", status: undefined },
    });
  });

  it("can list removed members instead", async () => {
    await listMembers("o1", { status: "removed" });

    expect(request).toHaveBeenCalledWith("/organizations/o1/members", {
      query: { cursor: undefined, status: "removed" },
    });
  });

  it("changes a member's role", async () => {
    await changeMemberRole("m1", "r1");

    expect(request).toHaveBeenCalledWith("/organization-members/m1", {
      method: "PATCH",
      body: { roleId: "r1" },
    });
  });

  it("reinstates a removed member", async () => {
    await reinstateMember("m1");

    expect(request).toHaveBeenCalledWith("/organization-members/m1", {
      method: "PATCH",
      body: { status: "active" },
    });
  });

  it("removes a member", async () => {
    await removeMember("m1");

    expect(request).toHaveBeenCalledWith("/organization-members/m1", { method: "DELETE" });
  });
});

describe("invites", () => {
  it("creates an invite with a role, an expiry, and an optional number of uses", async () => {
    await createInvite("o1", { roleId: "r1", expiresIn: "30d", maxUses: 5 });

    expect(request).toHaveBeenCalledWith("/organizations/o1/invites", {
      method: "POST",
      body: { roleId: "r1", expiresIn: "30d", maxUses: 5 },
    });
  });

  it("leaves max uses out of the request when it isn't set", async () => {
    await createInvite("o1", { roleId: "r1", expiresIn: "7d" });

    expect(request).toHaveBeenCalledWith("/organizations/o1/invites", {
      method: "POST",
      body: { roleId: "r1", expiresIn: "7d" },
    });
  });

  it("lists invites, a page at a time", async () => {
    await listInvites("o1", { cursor: "c1" });

    expect(request).toHaveBeenCalledWith("/organizations/o1/invites", {
      query: { cursor: "c1" },
    });
  });

  it("revokes an invite", async () => {
    await revokeInvite("i1");

    expect(request).toHaveBeenCalledWith("/organization-invites/i1", { method: "DELETE" });
  });
});

describe("roles", () => {
  it("lists the roles an organization can choose from", async () => {
    await listRoles("o1");

    expect(request).toHaveBeenCalledWith("/organizations/o1/roles");
  });
});
