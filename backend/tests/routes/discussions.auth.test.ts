import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

const ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

describe("discussion endpoints require authentication", () => {
  it.each([
    ["get", `/api/v1/organizations/${ID}/discussion-posts`],
    ["post", `/api/v1/organizations/${ID}/discussion-posts`],
    ["post", `/api/v1/organizations/${ID}/discussion-photo-uploads`],
    ["get", `/api/v1/organizations/${ID}/discussion-photos`],
    ["get", `/api/v1/discussion-posts/${ID}`],
    ["patch", `/api/v1/discussion-posts/${ID}`],
    ["delete", `/api/v1/discussion-posts/${ID}`],
    ["get", `/api/v1/discussion-posts/${ID}/replies`],
    ["post", `/api/v1/discussion-posts/${ID}/replies`],
    ["patch", `/api/v1/discussion-replies/${ID}`],
    ["delete", `/api/v1/discussion-replies/${ID}`],
  ] as const)("%s %s is rejected without a token", async (method, path) => {
    const res = await request(app)[method](path).send({});

    expect(res.status).toBe(401);
  });
});
