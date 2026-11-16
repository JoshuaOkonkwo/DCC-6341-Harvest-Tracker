import { apiRequest } from "@/lib/api";

import { createObservation, listObservations } from "./api";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  apiRequest: jest.fn(),
}));
const request = jest.mocked(apiRequest);

const VALUES = {
  observedAt: "2026-04-14T09:30:00.000Z",
  notes: "Healthy growth",
  measurements: [{ metricName: "height", value: "18", unit: "cm" }],
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe("observations", () => {
  it("lists a planting's observations a page at a time", async () => {
    await listObservations("p1", { cursor: "c1" });

    expect(request).toHaveBeenCalledWith("/plantings/p1/observations", { query: { cursor: "c1" } });
  });

  it("records an observation with its measurements", async () => {
    await createObservation("p1", VALUES);

    expect(request).toHaveBeenCalledWith("/plantings/p1/observations", {
      method: "POST",
      body: VALUES,
    });
  });

  it("leaves out notes that weren't given", async () => {
    await createObservation("p1", { ...VALUES, notes: undefined });

    expect(request.mock.calls[0][1]?.body).not.toHaveProperty("notes");
  });

  it("sends photos already sent for the planting, in order", async () => {
    await createObservation("p1", VALUES, ["f1", "f2"]);

    expect(request.mock.calls[0][1]?.body).toMatchObject({
      photos: [{ storedFileId: "f1" }, { storedFileId: "f2" }],
    });
  });
});
