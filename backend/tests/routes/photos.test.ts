import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeCursor } from "../../src/lib/pagination.js";
import { errorHandler } from "../../src/middleware/errorHandler.js";

const services = vi.hoisted(() => ({
  startPhotoUpload: vi.fn(),
  attachPhoto: vi.fn(),
  listPhotos: vi.fn(),
  deletePhoto: vi.fn(),
}));

vi.mock("../../src/services/photoService.js", () => services);

import photosRouter from "../../src/routes/photos.js";

const PLANTING = "55555555-5555-4555-8555-555555555555";
const FILE = "88888888-8888-4888-8888-888888888888";
const PHOTO = "99999999-9999-4999-8999-999999999999";
const TEN_MB = 10 * 1024 * 1024;
const DETAILS = { filename: "tomato.png", mediaType: "image/png", byteSize: 1024 };

function makeApp(userId?: string) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (userId) (req as unknown as { user: { id: string } }).user = { id: userId };
    next();
  });
  app.use("/api/v1", photosRouter);
  app.use(errorHandler);
  return app;
}

beforeEach(() => {
  for (const service of Object.values(services)) service.mockReset();
});

describe("authentication", () => {
  it.each([
    ["post", `/api/v1/plantings/${PLANTING}/photo-uploads`],
    ["post", `/api/v1/plantings/${PLANTING}/photos`],
    ["get", `/api/v1/plantings/${PLANTING}/photos`],
    ["delete", `/api/v1/photos/${PHOTO}`],
  ] as const)("%s %s needs a signed-in user", async (method, path) => {
    const res = await request(makeApp())[method](path).send({});

    expect(res.status).toBe(401);
    for (const service of Object.values(services)) expect(service).not.toHaveBeenCalled();
  });
});

describe("POST /plantings/:plantingId/photo-uploads", () => {
  it("returns where to upload the file", async () => {
    services.startPhotoUpload.mockResolvedValue({
      storedFileId: FILE,
      uploadUrl: "https://signed",
    });

    const res = await request(makeApp("u1"))
      .post(`/api/v1/plantings/${PLANTING}/photo-uploads`)
      .send({ ...DETAILS, filename: "  tomato.png  " });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ storedFileId: FILE, uploadUrl: "https://signed" });
    expect(services.startPhotoUpload).toHaveBeenCalledWith("u1", PLANTING, DETAILS);
  });

  it("accepts a photo at the size limit", async () => {
    services.startPhotoUpload.mockResolvedValue({});

    const res = await request(makeApp("u1"))
      .post(`/api/v1/plantings/${PLANTING}/photo-uploads`)
      .send({ ...DETAILS, byteSize: TEN_MB });

    expect(res.status).toBe(201);
  });

  it.each([
    ["no filename", { ...DETAILS, filename: "  " }],
    ["a filename over 255 characters", { ...DETAILS, filename: "x".repeat(256) }],
    ["a type that isn't a photo", { ...DETAILS, mediaType: "application/pdf" }],
    ["an empty file", { ...DETAILS, byteSize: 0 }],
    ["a size that isn't whole", { ...DETAILS, byteSize: 1.5 }],
    ["a file over the size limit", { ...DETAILS, byteSize: TEN_MB + 1 }],
    ["unknown fields", { ...DETAILS, storageObjectKey: "somewhere/else.png" }],
  ])("returns 400 for %s", async (_name, body) => {
    const res = await request(makeApp("u1"))
      .post(`/api/v1/plantings/${PLANTING}/photo-uploads`)
      .send(body);

    expect(res.status).toBe(400);
    expect(services.startPhotoUpload).not.toHaveBeenCalled();
  });
});

describe("POST /plantings/:plantingId/photos", () => {
  it("attaches the uploaded file", async () => {
    services.attachPhoto.mockResolvedValue({ id: PHOTO, plantingId: PLANTING });

    const res = await request(makeApp("u1"))
      .post(`/api/v1/plantings/${PLANTING}/photos`)
      .send({ storedFileId: FILE, caption: " First leaves " });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: PHOTO, plantingId: PLANTING });
    expect(services.attachPhoto).toHaveBeenCalledWith("u1", PLANTING, {
      storedFileId: FILE,
      caption: "First leaves",
    });
  });

  it.each([
    ["no file", {}],
    ["a file id that isn't a uuid", { storedFileId: "nope" }],
    ["a caption over 500 characters", { storedFileId: FILE, caption: "x".repeat(501) }],
    ["unknown fields", { storedFileId: FILE, plantingId: PLANTING }],
  ])("returns 400 for %s", async (_name, body) => {
    const res = await request(makeApp("u1"))
      .post(`/api/v1/plantings/${PLANTING}/photos`)
      .send(body);

    expect(res.status).toBe(400);
    expect(services.attachPhoto).not.toHaveBeenCalled();
  });
});

describe("GET /plantings/:plantingId/photos", () => {
  it("lists the photos with a cursor", async () => {
    const next = { createdAt: "2026-10-22 18:00:00+00", id: PHOTO };
    services.listPhotos.mockResolvedValue({ items: [{ id: PHOTO, url: "https://view" }], next });

    const res = await request(makeApp("u1")).get(`/api/v1/plantings/${PLANTING}/photos`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      items: [{ id: PHOTO, url: "https://view" }],
      nextCursor: encodeCursor(next),
    });
    expect(services.listPhotos).toHaveBeenCalledWith("u1", PLANTING, {
      limit: 20,
      after: undefined,
    });
  });
});

describe("DELETE /photos/:photoId", () => {
  it("removes the photo and returns 204", async () => {
    services.deletePhoto.mockResolvedValue(undefined);

    const res = await request(makeApp("u1")).delete(`/api/v1/photos/${PHOTO}`);

    expect(res.status).toBe(204);
    expect(services.deletePhoto).toHaveBeenCalledWith("u1", PHOTO);
  });

  it("passes a 403 through", async () => {
    services.deletePhoto.mockRejectedValue(
      Object.assign(new Error("You do not have permission to delete this photo."), { status: 403 }),
    );

    const res = await request(makeApp("u1")).delete(`/api/v1/photos/${PHOTO}`);

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "You do not have permission to delete this photo." });
  });
});

describe("invalid ids", () => {
  it.each([
    ["post", "/api/v1/plantings/nope/photo-uploads"],
    ["post", "/api/v1/plantings/nope/photos"],
    ["get", "/api/v1/plantings/nope/photos"],
    ["delete", "/api/v1/photos/nope"],
  ] as const)("%s %s returns 400", async (method, path) => {
    const res = await request(makeApp("u1"))[method](path).send(DETAILS);

    expect(res.status).toBe(400);
    for (const service of Object.values(services)) expect(service).not.toHaveBeenCalled();
  });
});
