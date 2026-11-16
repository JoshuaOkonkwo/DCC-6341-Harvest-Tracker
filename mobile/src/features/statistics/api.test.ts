import { apiRequest } from "@/lib/api";
import { getStatistics, listStatisticsChoices } from "./api";
jest.mock("@/lib/api", () => ({ apiRequest: jest.fn() }));
it("uses the common authenticated client for charts, filters and cancellation", () => {
  const signal = new AbortController().signal;
  const filters = {
    from: "2026-01-01",
    to: "2026-01-31",
    timeZone: "America/New_York",
    plantingIds: "a,b",
    metric: "height",
    unit: "cm",
  };
  getStatistics("growth", filters, signal);
  expect(apiRequest).toHaveBeenCalledWith("/statistics/growth", { query: filters, signal });
  listStatisticsChoices("plantings", { crop: "basil", cursor: "next" }, signal);
  expect(apiRequest).toHaveBeenCalledWith("/statistics/plantings", {
    query: { crop: "basil", cursor: "next" },
    signal,
  });
});
