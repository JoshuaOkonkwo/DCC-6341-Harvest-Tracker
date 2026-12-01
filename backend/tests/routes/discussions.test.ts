import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeCursor } from "../../src/lib/pagination.js";
import { errorHandler } from "../../src/middleware/errorHandler.js";

const services = vi.hoisted(() => ({
  listPosts: vi.fn(),
  createPost: vi.fn(),
  startDiscussionPhotoUpload: vi.fn(),
  listBoardPhotos: vi.fn(),
  getPost: vi.fn(),
  updatePost: vi.fn(),
  deletePost: vi.fn(),
  listReplies: vi.fn(),
  createReply: vi.fn(),
  updateReply: vi.fn(),
  deleteReply: vi.fn(),
}));

vi.mock("../../src/services/discussionService.js", () => services);

import discussionsRouter from "../../src/routes/discussions.js";

const ORG = "11111111-1111-4111-8111-111111111111";
const POST = "22222222-2222-4222-8222-222222222222";
const REPLY = "33333333-3333-4333-8333-333333333333";
const FILE = "44444444-4444-4444-8444-444444444444";
const FILE2 = "55555555-5555-4555-8555-555555555555";
const RECORD = "66666666-6666-4666-8666-666666666666";

function makeApp(userId?: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (userId) (req as unknown as { user: { id: string } }).user = { id: userId };
    next();
  });
  app.use("/api/v1", discussionsRouter);
  app.use(errorHandler);
  return app;
}

beforeEach(() => {
  for (const service of Object.values(services)) service.mockReset();
});

describe("GET /organizations/:organizationId/discussion-posts", () => {
  it("lists posts with a cursor", async () => {
    const next = { createdAt: "2026-12-01 18:00:00+00", id: POST };
    services.listPosts.mockResolvedValue({ items: [{ id: POST }], next });

    const res = await request(makeApp("u1")).get(
      `/api/v1/organizations/${ORG}/discussion-posts?limit=5`,
    );

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [{ id: POST }], nextCursor: encodeCursor(next) });
    expect(services.listPosts).toHaveBeenCalledWith("u1", ORG, { limit: 5, after: undefined });
  });

  it("returns 400 for an organization id that isn't a uuid", async () => {
    const res = await request(makeApp("u1")).get("/api/v1/organizations/nope/discussion-posts");

    expect(res.status).toBe(400);
    expect(services.listPosts).not.toHaveBeenCalled();
  });
});

describe("POST /organizations/:organizationId/discussion-posts", () => {
  it("trims the text and passes photos and links on", async () => {
    services.createPost.mockResolvedValue({ id: POST });
    const links = [{ kind: "harvest", id: RECORD }];

    const res = await request(makeApp("u1"))
      .post(`/api/v1/organizations/${ORG}/discussion-posts`)
      .send({ body: "  Flowers!  ", photoIds: [FILE], links });

    expect(res.status).toBe(201);
    expect(services.createPost).toHaveBeenCalledWith("u1", ORG, {
      body: "Flowers!",
      photoIds: [FILE],
      links,
    });
  });

  const record = (kind: string, id = RECORD) => ({ kind, id });
  it.each([
    ["no text", {}],
    ["blank text", { body: "   " }],
    ["text over 2000 characters", { body: "x".repeat(2001) }],
    ["more than 4 photos", { body: "Hi", photoIds: [FILE, FILE2, RECORD, POST, ORG] }],
    ["the same photo twice", { body: "Hi", photoIds: [FILE, FILE] }],
    ["a photo id that isn't a uuid", { body: "Hi", photoIds: ["nope"] }],
    [
      "more than 3 links",
      {
        body: "Hi",
        links: [
          record("planting"),
          record("observation"),
          record("harvest"),
          record("planting", FILE),
        ],
      },
    ],
    ["the same record twice", { body: "Hi", links: [record("planting"), record("planting")] }],
    ["a link to something else", { body: "Hi", links: [record("garden")] }],
    ["a kept link on a new post", { body: "Hi", links: [{ linkId: FILE }] }],
    ["unknown fields", { body: "Hi", organizationId: ORG }],
  ])("returns 400 for %s", async (_name, body) => {
    const res = await request(makeApp("u1"))
      .post(`/api/v1/organizations/${ORG}/discussion-posts`)
      .send(body);

    expect(res.status).toBe(400);
    expect(services.createPost).not.toHaveBeenCalled();
  });
});

describe("POST /organizations/:organizationId/discussion-photo-uploads", () => {
  it("returns where to upload the file", async () => {
    services.startDiscussionPhotoUpload.mockResolvedValue({ storedFileId: FILE, uploadUrl: "u" });
    const details = { filename: "a.jpg", mediaType: "image/jpeg", byteSize: 10 };

    const res = await request(makeApp("u1"))
      .post(`/api/v1/organizations/${ORG}/discussion-photo-uploads`)
      .send(details);

    expect(res.status).toBe(201);
    expect(services.startDiscussionPhotoUpload).toHaveBeenCalledWith("u1", ORG, details);
  });

  it("returns 400 for a file that isn't a photo", async () => {
    const res = await request(makeApp("u1"))
      .post(`/api/v1/organizations/${ORG}/discussion-photo-uploads`)
      .send({ filename: "a.pdf", mediaType: "application/pdf", byteSize: 10 });

    expect(res.status).toBe(400);
    expect(services.startDiscussionPhotoUpload).not.toHaveBeenCalled();
  });
});

describe("PATCH /discussion-posts/:postId", () => {
  it("passes only the fields sent", async () => {
    services.updatePost.mockResolvedValue({ id: POST });

    const res = await request(makeApp("u1"))
      .patch(`/api/v1/discussion-posts/${POST}`)
      .send({ photoIds: [] });

    expect(res.status).toBe(200);
    expect(services.updatePost).toHaveBeenCalledWith("u1", POST, { photoIds: [] });
  });

  it("takes links kept by their id alongside new ones", async () => {
    services.updatePost.mockResolvedValue({ id: POST });
    const links = [{ linkId: FILE }, { kind: "planting", id: RECORD }];

    const res = await request(makeApp("u1"))
      .patch(`/api/v1/discussion-posts/${POST}`)
      .send({ links });

    expect(res.status).toBe(200);
    expect(services.updatePost).toHaveBeenCalledWith("u1", POST, { links });
  });

  it("returns 400 for the same kept link twice", async () => {
    const res = await request(makeApp("u1"))
      .patch(`/api/v1/discussion-posts/${POST}`)
      .send({ links: [{ linkId: FILE }, { linkId: FILE }] });

    expect(res.status).toBe(400);
  });

  it("returns 400 when nothing is sent", async () => {
    const res = await request(makeApp("u1")).patch(`/api/v1/discussion-posts/${POST}`).send({});

    expect(res.status).toBe(400);
    expect(services.updatePost).not.toHaveBeenCalled();
  });
});

describe("deleting", () => {
  it("deletes a post", async () => {
    const res = await request(makeApp("u1")).delete(`/api/v1/discussion-posts/${POST}`);

    expect(res.status).toBe(204);
    expect(services.deletePost).toHaveBeenCalledWith("u1", POST);
  });

  it("deletes a reply", async () => {
    const res = await request(makeApp("u1")).delete(`/api/v1/discussion-replies/${REPLY}`);

    expect(res.status).toBe(204);
    expect(services.deleteReply).toHaveBeenCalledWith("u1", REPLY);
  });
});

describe("replies", () => {
  it("writes a reply, trimmed", async () => {
    services.createReply.mockResolvedValue({ id: REPLY });

    const res = await request(makeApp("u1"))
      .post(`/api/v1/discussion-posts/${POST}/replies`)
      .send({ body: " Nice! " });

    expect(res.status).toBe(201);
    expect(services.createReply).toHaveBeenCalledWith("u1", POST, "Nice!");
  });

  it.each([
    ["no text", {}],
    ["text over 1000 characters", { body: "x".repeat(1001) }],
    ["photos", { body: "Hi", photoIds: [FILE] }],
  ])("returns 400 for a reply with %s", async (_name, body) => {
    const res = await request(makeApp("u1"))
      .post(`/api/v1/discussion-posts/${POST}/replies`)
      .send(body);

    expect(res.status).toBe(400);
    expect(services.createReply).not.toHaveBeenCalled();
  });

  it("changes a reply's text", async () => {
    services.updateReply.mockResolvedValue({ id: REPLY });

    const res = await request(makeApp("u1"))
      .patch(`/api/v1/discussion-replies/${REPLY}`)
      .send({ body: "Changed" });

    expect(res.status).toBe(200);
    expect(services.updateReply).toHaveBeenCalledWith("u1", REPLY, "Changed");
  });

  it("lists replies with a cursor", async () => {
    services.listReplies.mockResolvedValue({ items: [], next: null });

    const res = await request(makeApp("u1")).get(`/api/v1/discussion-posts/${POST}/replies`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [], nextCursor: null });
  });
});
