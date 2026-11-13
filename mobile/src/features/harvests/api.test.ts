import { apiRequest } from "@/lib/api";

import { createHarvest, deleteHarvest, getHarvest, listHarvests, updateHarvest } from "./api";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  apiRequest: jest.fn(),
}));
const request = jest.mocked(apiRequest);

const VALUES = {
  harvestedAt: "2026-06-10T12:00:00.000Z",
  yieldQuantity: "3",
  yieldUnit: "lb",
  destination: "Cafeteria",
  notes: "First pick",
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe("harvests", () => {
  it("lists a planting's harvests a page at a time", async () => {
    await listHarvests("p1", { cursor: "c1" });

    expect(request).toHaveBeenCalledWith("/plantings/p1/harvests", { query: { cursor: "c1" } });
  });

  it("records a harvest", async () => {
    await createHarvest("p1", VALUES);

    expect(request).toHaveBeenCalledWith("/plantings/p1/harvests", {
      method: "POST",
      body: VALUES,
    });
  });

  it("leaves out a destination and notes that weren't given", async () => {
    await createHarvest("p1", { ...VALUES, destination: undefined, notes: undefined });

    const body = request.mock.calls[0][1]?.body;
    expect(body).not.toHaveProperty("destination");
    expect(body).not.toHaveProperty("notes");
    expect(body).not.toHaveProperty("photos");
  });

  it("sends photos already sent for the planting, in order", async () => {
    await createHarvest("p1", VALUES, ["f1", "f2"]);

    expect(request.mock.calls[0][1]?.body).toMatchObject({
      photos: [{ storedFileId: "f1" }, { storedFileId: "f2" }],
    });
  });

  it("reads one harvest", async () => {
    await getHarvest("h1");

    expect(request).toHaveBeenCalledWith("/harvests/h1");
  });

  it("sends only the changes, with null to clear", async () => {
    await updateHarvest("h1", { yieldQuantity: "4", notes: null });

    expect(request).toHaveBeenCalledWith("/harvests/h1", {
      method: "PATCH",
      body: { yieldQuantity: "4", notes: null },
    });
  });

  it("deletes a harvest", async () => {
    await deleteHarvest("h1");

    expect(request).toHaveBeenCalledWith("/harvests/h1", { method: "DELETE" });
  });
});
