import { apiRequest } from "@/lib/api";
import { getDashboard } from "./api";
jest.mock("@/lib/api", () => ({ apiRequest: jest.fn() }));
it("uses the common client with time zone and cancellation", async () => {
  const controller = new AbortController();
  jest.mocked(apiRequest).mockResolvedValue({ gardenCount: 0 });
  await expect(getDashboard(controller.signal)).resolves.toEqual({ gardenCount: 0 });
  expect(apiRequest).toHaveBeenCalledWith("/dashboard", {
    query: { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" },
    signal: controller.signal,
  });
});
