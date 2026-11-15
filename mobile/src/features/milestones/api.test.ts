import { apiRequest } from "@/lib/api";

import { listMilestones, markStage, recordMilestoneViews, unmarkMilestone } from "./api";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  apiRequest: jest.fn(),
}));
const request = jest.mocked(apiRequest);

beforeEach(() => {
  jest.clearAllMocks();
});

describe("milestones", () => {
  it("lists a planting's stages", async () => {
    await listMilestones("p1");

    expect(request).toHaveBeenCalledWith("/plantings/p1/milestones");
  });

  it("marks a stage reached", async () => {
    await markStage("p1", "true_leaves", "2026-04-02T16:00:00.000Z");

    expect(request).toHaveBeenCalledWith("/plantings/p1/milestones", {
      method: "POST",
      body: { stage: "true_leaves", reachedAt: "2026-04-02T16:00:00.000Z" },
    });
  });

  it("unmarks a stage", async () => {
    await unmarkMilestone("m1");

    expect(request).toHaveBeenCalledWith("/milestones/m1", { method: "DELETE" });
  });

  it("records that the congratulations were seen", async () => {
    await recordMilestoneViews("p1");

    expect(request).toHaveBeenCalledWith("/plantings/p1/milestone-views", { method: "POST" });
  });
});
