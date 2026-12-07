import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

const ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

describe("activity submission endpoints require authentication", () => {
  it.each([
    ["post", `/api/v1/activities/${ID}/submissions`],
    ["get", `/api/v1/activities/${ID}/my-submission`],
    ["get", `/api/v1/activities/${ID}/students/${ID}/submissions`],
    ["get", `/api/v1/submissions/${ID}`],
    ["patch", `/api/v1/submissions/${ID}`],
    ["delete", `/api/v1/submissions/${ID}`],
    ["post", `/api/v1/submissions/${ID}/submit`],
    ["post", `/api/v1/submissions/${ID}/withdraw`],
    ["post", `/api/v1/submissions/${ID}/reopen`],
    ["post", `/api/v1/submissions/${ID}/evidence-uploads`],
    ["post", `/api/v1/submissions/${ID}/evidence`],
    ["delete", `/api/v1/submissions/${ID}/evidence/${ID}`],
  ] as const)("%s %s is rejected without a token", async (method, path) => {
    const res = await request(app)[method](path).send({});

    expect(res.status).toBe(401);
  });
});
