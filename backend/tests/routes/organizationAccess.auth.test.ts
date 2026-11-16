import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

const ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

describe("organization access endpoints require authentication", () => {
  it.each([
    ["get", `/api/v1/organizations/${ID}/members`],
    ["patch", `/api/v1/organization-members/${ID}`],
    ["delete", `/api/v1/organization-members/${ID}`],
    ["post", `/api/v1/organizations/${ID}/invites`],
    ["get", `/api/v1/organizations/${ID}/invites`],
    ["get", `/api/v1/organizations/${ID}/roles`],
    ["delete", `/api/v1/organization-invites/${ID}`],
    ["post", "/api/v1/organization-invites/lookup"],
    ["post", "/api/v1/organization-invites/redeem"],
    ["delete", `/api/v1/organizations/${ID}/membership`],
    ["post", `/api/v1/organizations/${ID}/transfer-ownership`],
    ["get", `/api/v1/gardens/${ID}/role-access`],
    ["put", `/api/v1/gardens/${ID}/role-access/${ID}`],
    ["delete", `/api/v1/gardens/${ID}/role-access/${ID}`],
    ["get", `/api/v1/gardens/${ID}/permissions`],
    ["put", `/api/v1/gardens/${ID}/permissions/${ID}`],
    ["delete", `/api/v1/gardens/${ID}/permissions/${ID}`],
  ] as const)("%s %s is rejected without a token", async (method, path) => {
    const res = await request(app)[method](path).send({});

    expect(res.status).toBe(401);
  });
});
