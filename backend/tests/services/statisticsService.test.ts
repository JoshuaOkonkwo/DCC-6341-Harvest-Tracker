import { beforeEach, expect, it, vi } from "vitest";
vi.mock("../../src/repositories/executor.js", () => ({
  inTransaction: (work: (executor: object) => Promise<unknown>) => work({}),
}));
vi.mock("../../src/repositories/statisticsRepository.js", () => ({
  checkStatisticsSelection: vi.fn(),
  harvestUnits: vi.fn(),
  harvestDataset: vi.fn(),
  plantingGardens: vi.fn(),
}));
import * as repository from "../../src/repositories/statisticsRepository.js";
import { getStatistics } from "../../src/services/statisticsService.js";
const query = { from: "2026-01-01", to: "2026-01-31", timeZone: "UTC", plantingIds: ["planting"] };
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(repository.harvestDataset).mockResolvedValue([]);
  // Recording rights are covered by the database tests.
  vi.mocked(repository.plantingGardens).mockResolvedValue([]);
});
it("uses lifetime weight frequency even when count units or in-period weights are more common", async () => {
  vi.mocked(repository.harvestUnits).mockResolvedValue([
    { unit: " KG ", count: 5, periodCount: 0 },
    { unit: "g", count: 2, periodCount: 2 },
    { unit: "bunches", count: 100, periodCount: 99 },
    { unit: "heads", count: 30, periodCount: 30 },
  ]);
  const result = await getStatistics("user", "harvests", query);
  expect(result.unit).toBe("kg");
  expect([...result.units].sort()).toEqual(["g", "kg", "lb", "oz"]);
  expect(repository.harvestDataset).toHaveBeenCalledWith(
    expect.anything(),
    "user",
    query,
    "kg",
    false,
  );
});
it("does not fabricate points for non-weight harvests and still reports excluded records", async () => {
  vi.mocked(repository.harvestUnits).mockResolvedValue([
    { unit: "heads", count: 5, periodCount: 2 },
  ]);
  const result = await getStatistics("user", "harvests", query);
  expect(result).toMatchObject({
    unit: null,
    units: [],
    series: [],
    recordCount: 0,
    excludedCount: 2,
  });
  expect(repository.harvestDataset).not.toHaveBeenCalled();
});
it.each(["heads", "bunches", "cm"])("rejects an explicit non-weight unit %s", async (unit) => {
  vi.mocked(repository.harvestUnits).mockResolvedValue([{ unit, count: 1, periodCount: 1 }]);
  await expect(getStatistics("user", "harvests", { ...query, unit })).rejects.toMatchObject({
    status: 400,
  });
});
it("allows manual weight conversion and breaks lifetime frequency ties alphabetically", async () => {
  vi.mocked(repository.harvestUnits).mockResolvedValue([
    { unit: "lb", count: 2, periodCount: 2 },
    { unit: "oz", count: 2, periodCount: 0 },
  ]);
  expect((await getStatistics("user", "harvests", query)).unit).toBe("lb");
  expect((await getStatistics("user", "harvests", { ...query, unit: "g" })).unit).toBe("g");
});
