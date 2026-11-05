import { apiRequest } from "@/lib/api";

import {
  createGarden,
  createGardenBed,
  deleteGarden,
  deleteGardenBed,
  getGarden,
  getGardenBed,
  listGardenBeds,
  listGardenOverrides,
  listGardens,
  removeGardenOverride,
  setGardenOverride,
  updateGarden,
  updateGardenBed,
} from "./api";

jest.mock("@/lib/api");
const request = jest.mocked(apiRequest);

beforeEach(() => {
  jest.clearAllMocks();
  request.mockResolvedValue({ items: [], nextCursor: null });
});

describe("garden access", () => {
  it("lists who has an override on a garden", async () => {
    await listGardenOverrides("g1");

    expect(request).toHaveBeenCalledWith("/gardens/g1/permissions");
  });

  it("gives a member a role on a garden", async () => {
    await setGardenOverride("g1", "m1", "r1");

    expect(request).toHaveBeenCalledWith("/gardens/g1/permissions/m1", {
      method: "PUT",
      body: { roleId: "r1" },
    });
  });

  it("removes a member's override", async () => {
    await removeGardenOverride("g1", "m1");

    expect(request).toHaveBeenCalledWith("/gardens/g1/permissions/m1", { method: "DELETE" });
  });
});

describe("gardens", () => {
  it("lists the gardens the person can see, a page at a time", async () => {
    await listGardens({ cursor: "c1" });

    expect(request).toHaveBeenCalledWith("/gardens", { query: { cursor: "c1" } });
  });

  it("can list only one organization's gardens", async () => {
    await listGardens({ organizationId: "o1" });

    expect(request).toHaveBeenCalledWith("/gardens", {
      query: { cursor: undefined, organizationId: "o1" },
    });
  });

  it("gets one garden", async () => {
    await getGarden("g1");

    expect(request).toHaveBeenCalledWith("/gardens/g1");
  });

  it("creates a personal garden from a name, description and grid size", async () => {
    await createGarden({
      name: "Back yard",
      description: "By the shed",
      gridRows: 4,
      gridColumns: 6,
    });

    expect(request).toHaveBeenCalledWith("/gardens", {
      method: "POST",
      body: { name: "Back yard", description: "By the shed", gridRows: 4, gridColumns: 6 },
    });
  });

  it("leaves the description out when there isn't one", async () => {
    await createGarden({ name: "Back yard", gridRows: 5, gridColumns: 5 });

    expect(request).toHaveBeenCalledWith("/gardens", {
      method: "POST",
      body: { name: "Back yard", gridRows: 5, gridColumns: 5 },
    });
  });

  it("changes a garden, including its size, and can clear its description", async () => {
    await updateGarden("g1", { name: "Front yard", description: null, gridRows: 8 });

    expect(request).toHaveBeenCalledWith("/gardens/g1", {
      method: "PATCH",
      body: { name: "Front yard", description: null, gridRows: 8 },
    });
  });

  it("deletes a garden", async () => {
    await deleteGarden("g1");

    expect(request).toHaveBeenCalledWith("/gardens/g1", { method: "DELETE" });
  });
});

describe("organization gardens", () => {
  it("creates a garden for an organization", async () => {
    await createGarden({ name: "North plot", organizationId: "o1", gridRows: 3, gridColumns: 3 });

    expect(request).toHaveBeenCalledWith("/gardens", {
      method: "POST",
      body: { name: "North plot", organizationId: "o1", gridRows: 3, gridColumns: 3 },
    });
  });
});

describe("garden beds", () => {
  it("lists a garden's beds, a page at a time", async () => {
    await listGardenBeds("g1", { cursor: "c1" });

    expect(request).toHaveBeenCalledWith("/gardens/g1/garden-beds", { query: { cursor: "c1" } });
  });

  it("can ask for more beds in one page, so a whole grid arrives in few requests", async () => {
    await listGardenBeds("g1", { limit: 100 });

    expect(request).toHaveBeenCalledWith("/gardens/g1/garden-beds", {
      query: { cursor: undefined, limit: 100 },
    });
  });

  it("adds a bed to a garden, in a cell of its grid", async () => {
    await createGardenBed("g1", {
      name: "Bed A",
      description: "Sunny",
      gridRow: 2,
      gridColumn: 3,
    });

    expect(request).toHaveBeenCalledWith("/gardens/g1/garden-beds", {
      method: "POST",
      body: { name: "Bed A", description: "Sunny", gridRow: 2, gridColumn: 3 },
    });
  });

  it("moves a bed to another cell", async () => {
    await updateGardenBed("b1", { gridRow: 1, gridColumn: 2 });

    expect(request).toHaveBeenCalledWith("/garden-beds/b1", {
      method: "PATCH",
      body: { gridRow: 1, gridColumn: 2 },
    });
  });

  it("gets one bed", async () => {
    await getGardenBed("b1");

    expect(request).toHaveBeenCalledWith("/garden-beds/b1");
  });

  it("changes a bed, and can clear its description", async () => {
    await updateGardenBed("b1", { name: "Raised bed", description: null });

    expect(request).toHaveBeenCalledWith("/garden-beds/b1", {
      method: "PATCH",
      body: { name: "Raised bed", description: null },
    });
  });

  it("deletes a bed", async () => {
    await deleteGardenBed("b1");

    expect(request).toHaveBeenCalledWith("/garden-beds/b1", { method: "DELETE" });
  });
});
