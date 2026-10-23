import { apiRequest } from "@/lib/api";

import { listGardenOverrides, removeGardenOverride, setGardenOverride } from "./api";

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
