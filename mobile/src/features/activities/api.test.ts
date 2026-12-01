import { apiRequest } from "@/lib/api";
import { sendToStorage } from "@/lib/storage-upload";

import {
  addEvidencePhoto,
  changeSubmission,
  createActivity,
  deleteActivity,
  getActivity,
  getParticipation,
  listActivities,
  startSubmission,
  submitSubmission,
  updateActivity,
} from "./api";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  apiRequest: jest.fn(),
}));
const request = jest.mocked(apiRequest);
jest.mock("@/lib/storage-upload", () => ({ sendToStorage: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
});

describe("activities", () => {
  it("creates one in a class", async () => {
    const input = {
      title: "Measure",
      instructions: "Measure each plant.",
      dueAt: "2026-12-04T15:00:00.000Z",
      link: { kind: "bed" as const, id: "b-1" },
      requirements: [{ requirementType: "photo" as const, minimumCount: 2 }],
      status: "published" as const,
    };

    await createActivity("c-1", input);

    expect(request).toHaveBeenCalledWith("/classrooms/c-1/activities", {
      method: "POST",
      body: input,
    });
  });

  it("lists a class's activities a page at a time", async () => {
    await listActivities("c-1", { scope: "archived", cursor: "x" });

    expect(request).toHaveBeenCalledWith("/classrooms/c-1/activities", {
      query: { scope: "archived", cursor: "x" },
    });
  });

  it("reads, changes, and deletes one", async () => {
    await getActivity("a-1");
    await updateActivity("a-1", { status: "closed" });
    await deleteActivity("a-1");

    expect(request.mock.calls).toEqual([
      ["/activities/a-1"],
      ["/activities/a-1", { method: "PATCH", body: { status: "closed" } }],
      ["/activities/a-1", { method: "DELETE" }],
    ]);
  });

  it("reads who has submitted", async () => {
    await getParticipation("a-1");

    expect(request).toHaveBeenCalledWith("/activities/a-1/participation");
  });
});

describe("submissions", () => {
  it("starts, changes, and hands in work", async () => {
    await startSubmission("a-1", "p-1");
    await changeSubmission("s-1", { observationIds: ["o-1"] });
    await submitSubmission("s-1");

    expect(request).toHaveBeenNthCalledWith(1, "/activities/a-1/submissions", {
      method: "POST",
      body: { plantingId: "p-1" },
    });
    expect(request).toHaveBeenNthCalledWith(2, "/submissions/s-1", {
      method: "PATCH",
      body: { observationIds: ["o-1"] },
    });
    expect(request).toHaveBeenNthCalledWith(3, "/submissions/s-1/submit", { method: "POST" });
  });

  it("uploads a photo then attaches it to the work", async () => {
    request.mockResolvedValueOnce({ storedFileId: "f-1", uploadUrl: "https://upload" });
    request.mockResolvedValueOnce({ id: "s-1" });
    const photo = {
      uri: "file:///w.jpg",
      filename: "w.jpg",
      mediaType: "image/jpeg" as const,
      byteSize: 1000,
    };

    await addEvidencePhoto("s-1", photo);

    expect(request).toHaveBeenNthCalledWith(1, "/submissions/s-1/evidence-uploads", {
      method: "POST",
      body: { filename: "w.jpg", mediaType: "image/jpeg", byteSize: 1000 },
    });
    expect(jest.mocked(sendToStorage)).toHaveBeenCalledWith("https://upload", photo);
    expect(request).toHaveBeenNthCalledWith(2, "/submissions/s-1/evidence", {
      method: "POST",
      body: { storedFileId: "f-1" },
    });
  });
});
