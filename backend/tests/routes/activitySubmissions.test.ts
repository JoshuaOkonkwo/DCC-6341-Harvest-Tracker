import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../../src/middleware/errorHandler.js";

const services = vi.hoisted(() => ({
  startSubmission: vi.fn(),
  getMySubmission: vi.fn(),
  listStudentSubmissions: vi.fn(),
  getSubmission: vi.fn(),
  changeSubmission: vi.fn(),
  discardSubmission: vi.fn(),
  submitSubmission: vi.fn(),
  withdrawSubmission: vi.fn(),
  reopenSubmission: vi.fn(),
  startEvidenceUpload: vi.fn(),
  attachEvidence: vi.fn(),
  detachEvidence: vi.fn(),
}));

vi.mock("../../src/services/activitySubmissionService.js", () => services);

import submissionsRouter from "../../src/routes/activitySubmissions.js";

const ACTIVITY = "33333333-3333-4333-8333-333333333333";
const SUBMISSION = "55555555-5555-4555-8555-555555555555";
const PLANTING = "66666666-6666-4666-8666-666666666666";
const OBSERVATION = "77777777-7777-4777-8777-777777777777";
const FILE = "88888888-8888-4888-8888-888888888888";
const STUDENT = "99999999-9999-4999-8999-999999999999";

// Fakes what the real auth middleware does: set req.user.
function makeApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as unknown as { user: { id: string } }).user = { id: "u1" };
    next();
  });
  app.use("/api/v1", submissionsRouter);
  app.use(errorHandler);
  return app;
}

beforeEach(() => {
  for (const service of Object.values(services)) service.mockReset();
});

describe("POST /activities/:activityId/submissions", () => {
  it("starts a version about a planting", async () => {
    services.startSubmission.mockResolvedValue({ id: SUBMISSION });

    const res = await request(makeApp())
      .post(`/api/v1/activities/${ACTIVITY}/submissions`)
      .send({ plantingId: PLANTING });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: SUBMISSION });
    expect(services.startSubmission).toHaveBeenCalledWith("u1", ACTIVITY, {
      plantingId: PLANTING,
    });
  });

  it("needs a planting, and rejects unknown fields", async () => {
    const missing = await request(makeApp())
      .post(`/api/v1/activities/${ACTIVITY}/submissions`)
      .send({});
    const extra = await request(makeApp())
      .post(`/api/v1/activities/${ACTIVITY}/submissions`)
      .send({ plantingId: PLANTING, status: "submitted" });

    expect(missing.status).toBe(400);
    expect(missing.body.error).toContain("plantingId");
    expect(extra.status).toBe(400);
    expect(services.startSubmission).not.toHaveBeenCalled();
  });

  it("rejects an invalid activity id", async () => {
    const res = await request(makeApp())
      .post("/api/v1/activities/not-an-id/submissions")
      .send({ plantingId: PLANTING });

    expect(res.status).toBe(400);
  });
});

describe("GET routes", () => {
  it("returns the student's own work without caching", async () => {
    services.getMySubmission.mockResolvedValue({ status: "pending", submission: null });

    const res = await request(makeApp()).get(`/api/v1/activities/${ACTIVITY}/my-submission`);

    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toEqual({ status: "pending", submission: null });
    expect(services.getMySubmission).toHaveBeenCalledWith("u1", ACTIVITY);
  });

  it("lists a student's handed-in versions", async () => {
    services.listStudentSubmissions.mockResolvedValue([{ id: SUBMISSION, version: 1 }]);

    const res = await request(makeApp()).get(
      `/api/v1/activities/${ACTIVITY}/students/${STUDENT}/submissions`,
    );

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [{ id: SUBMISSION, version: 1 }] });
    expect(services.listStudentSubmissions).toHaveBeenCalledWith("u1", ACTIVITY, STUDENT);
  });

  it("returns one version", async () => {
    services.getSubmission.mockResolvedValue({ id: SUBMISSION });

    const res = await request(makeApp()).get(`/api/v1/submissions/${SUBMISSION}`);

    expect(res.status).toBe(200);
    expect(services.getSubmission).toHaveBeenCalledWith("u1", SUBMISSION);
  });
});

describe("PATCH /submissions/:submissionId", () => {
  it("changes the planting and observations", async () => {
    services.changeSubmission.mockResolvedValue({ id: SUBMISSION });

    const res = await request(makeApp())
      .patch(`/api/v1/submissions/${SUBMISSION}`)
      .send({ plantingId: PLANTING, observationIds: [OBSERVATION] });

    expect(res.status).toBe(200);
    expect(services.changeSubmission).toHaveBeenCalledWith("u1", SUBMISSION, {
      plantingId: PLANTING,
      observationIds: [OBSERVATION],
    });
  });

  it("needs at least one field, and each observation only once", async () => {
    const empty = await request(makeApp()).patch(`/api/v1/submissions/${SUBMISSION}`).send({});
    const repeated = await request(makeApp())
      .patch(`/api/v1/submissions/${SUBMISSION}`)
      .send({ observationIds: [OBSERVATION, OBSERVATION] });

    expect(empty.status).toBe(400);
    expect(repeated.status).toBe(400);
    expect(repeated.body.error).toContain("Include each observation only once");
    expect(services.changeSubmission).not.toHaveBeenCalled();
  });

  it("allows no more than 50 observations", async () => {
    const ids = Array.from(
      { length: 51 },
      (_, i) => `77777777-7777-4777-8777-${String(i).padStart(12, "0")}`,
    );

    const res = await request(makeApp())
      .patch(`/api/v1/submissions/${SUBMISSION}`)
      .send({ observationIds: ids });

    expect(res.status).toBe(400);
  });
});

describe("handing in", () => {
  it("submits, withdraws, and discards", async () => {
    services.submitSubmission.mockResolvedValue({ id: SUBMISSION, status: "submitted" });
    services.withdrawSubmission.mockResolvedValue({ id: SUBMISSION, status: "withdrawn" });
    services.discardSubmission.mockResolvedValue(undefined);

    const submitted = await request(makeApp()).post(`/api/v1/submissions/${SUBMISSION}/submit`);
    const withdrawn = await request(makeApp()).post(`/api/v1/submissions/${SUBMISSION}/withdraw`);
    const discarded = await request(makeApp()).delete(`/api/v1/submissions/${SUBMISSION}`);

    expect(submitted.status).toBe(200);
    expect(withdrawn.status).toBe(200);
    expect(discarded.status).toBe(204);
    expect(services.submitSubmission).toHaveBeenCalledWith("u1", SUBMISSION);
    expect(services.withdrawSubmission).toHaveBeenCalledWith("u1", SUBMISSION);
    expect(services.discardSubmission).toHaveBeenCalledWith("u1", SUBMISSION);
  });

  it("turns withdrawn work back into a draft", async () => {
    services.reopenSubmission.mockResolvedValue({ id: SUBMISSION, status: "draft" });

    const res = await request(makeApp()).post(`/api/v1/submissions/${SUBMISSION}/reopen`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: SUBMISSION, status: "draft" });
    expect(services.reopenSubmission).toHaveBeenCalledWith("u1", SUBMISSION);
  });

  it("rejects an invalid submission id when reopening", async () => {
    const res = await request(makeApp()).post("/api/v1/submissions/not-a-uuid/reopen");

    expect(res.status).toBe(400);
    expect(services.reopenSubmission).not.toHaveBeenCalled();
  });
});

describe("evidence", () => {
  it("starts an upload of a JPEG or PNG", async () => {
    services.startEvidenceUpload.mockResolvedValue({ storedFileId: FILE, uploadUrl: "https://x" });

    const res = await request(makeApp())
      .post(`/api/v1/submissions/${SUBMISSION}/evidence-uploads`)
      .send({ filename: "worksheet.jpg", mediaType: "image/jpeg", byteSize: 1000 });

    expect(res.status).toBe(201);
    expect(services.startEvidenceUpload).toHaveBeenCalledWith("u1", SUBMISSION, {
      filename: "worksheet.jpg",
      mediaType: "image/jpeg",
      byteSize: 1000,
    });
  });

  it("rejects other file types", async () => {
    const res = await request(makeApp())
      .post(`/api/v1/submissions/${SUBMISSION}/evidence-uploads`)
      .send({ filename: "worksheet.pdf", mediaType: "application/pdf", byteSize: 1000 });

    expect(res.status).toBe(400);
    expect(services.startEvidenceUpload).not.toHaveBeenCalled();
  });

  it("attaches an upload with a trimmed caption, and takes one off", async () => {
    services.attachEvidence.mockResolvedValue({ id: SUBMISSION });
    services.detachEvidence.mockResolvedValue({ id: SUBMISSION });

    const attached = await request(makeApp())
      .post(`/api/v1/submissions/${SUBMISSION}/evidence`)
      .send({ storedFileId: FILE, caption: "  My worksheet " });
    const detached = await request(makeApp()).delete(
      `/api/v1/submissions/${SUBMISSION}/evidence/${FILE}`,
    );

    expect(attached.status).toBe(201);
    expect(services.attachEvidence).toHaveBeenCalledWith("u1", SUBMISSION, {
      storedFileId: FILE,
      caption: "My worksheet",
    });
    expect(detached.status).toBe(200);
    expect(services.detachEvidence).toHaveBeenCalledWith("u1", SUBMISSION, FILE);
  });
});
