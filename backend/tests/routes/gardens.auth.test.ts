import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

const ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

describe("garden endpoints require authentication", () => {
  it.each([
    ["post", "/api/v1/gardens"],
    ["get", "/api/v1/gardens"],
    ["get", `/api/v1/gardens/${ID}`],
    ["patch", `/api/v1/gardens/${ID}`],
    ["delete", `/api/v1/gardens/${ID}`],
    ["post", `/api/v1/gardens/${ID}/garden-beds`],
    ["get", `/api/v1/gardens/${ID}/garden-beds`],
    ["get", `/api/v1/garden-beds/${ID}`],
    ["get", `/api/v1/garden-beds/qr/${ID}`],
    ["patch", `/api/v1/garden-beds/${ID}`],
    ["delete", `/api/v1/garden-beds/${ID}`],
  ] as const)("%s %s is rejected without a token", async (method, path) => {
    const res = await request(app)[method](path).send({});

    expect(res.status).toBe(401);
  });
});
