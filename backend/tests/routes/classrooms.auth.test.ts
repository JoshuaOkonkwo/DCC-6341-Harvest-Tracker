import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

const ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

describe("classroom endpoints require authentication", () => {
  it.each([
    ["post", `/api/v1/organizations/${ID}/classrooms`],
    ["get", `/api/v1/organizations/${ID}/classrooms`],
    ["get", `/api/v1/classrooms/${ID}`],
    ["patch", `/api/v1/classrooms/${ID}`],
    ["delete", `/api/v1/classrooms/${ID}`],
    ["get", `/api/v1/classrooms/${ID}/members`],
    ["get", `/api/v1/classrooms/${ID}/candidates`],
    ["post", `/api/v1/classrooms/${ID}/members`],
    ["delete", `/api/v1/classroom-members/${ID}`],
    ["get", `/api/v1/classrooms/${ID}/gardens`],
    ["post", `/api/v1/classrooms/${ID}/gardens`],
    ["delete", `/api/v1/classrooms/${ID}/gardens/${ID}`],
    ["post", `/api/v1/classrooms/${ID}/invites`],
    ["get", `/api/v1/classrooms/${ID}/invites`],
    ["delete", `/api/v1/classrooms/${ID}/invites/${ID}`],
  ] as const)("%s %s is rejected without a token", async (method, path) => {
    const res = await request(app)[method](path).send({});

    expect(res.status).toBe(401);
  });
});
