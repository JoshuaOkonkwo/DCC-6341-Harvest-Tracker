import { apiRequest } from "@/lib/api";

import {
  createActivity,
  deleteActivity,
  getActivity,
  getParticipation,
  listActivities,
  updateActivity,
} from "./api";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  apiRequest: jest.fn(),
}));
const request = jest.mocked(apiRequest);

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
