import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

const ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

describe("classroom activity endpoints require authentication", () => {
  it.each([
    ["post", `/api/v1/classrooms/${ID}/activities`],
    ["get", `/api/v1/classrooms/${ID}/activities`],
    ["get", `/api/v1/activities/${ID}`],
    ["patch", `/api/v1/activities/${ID}`],
    ["delete", `/api/v1/activities/${ID}`],
    ["get", `/api/v1/activities/${ID}/participation`],
  ] as const)("%s %s is rejected without a token", async (method, path) => {
    const res = await request(app)[method](path).send({});

    expect(res.status).toBe(401);
  });
});
