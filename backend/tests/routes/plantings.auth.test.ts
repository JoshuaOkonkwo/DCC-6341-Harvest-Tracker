import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

const ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

describe("planting endpoints require authentication", () => {
  it.each([
    ["get", `/api/v1/garden-beds/${ID}/plantings`],
    ["post", `/api/v1/garden-beds/${ID}/plantings`],
    ["get", `/api/v1/garden-beds/${ID}/units`],
    ["get", `/api/v1/plantings/${ID}`],
    ["patch", `/api/v1/plantings/${ID}`],
    ["delete", `/api/v1/plantings/${ID}`],
  ] as const)("%s %s is rejected without a token", async (method, path) => {
    const res = await request(app)[method](path).send({});

    expect(res.status).toBe(401);
  });
});
