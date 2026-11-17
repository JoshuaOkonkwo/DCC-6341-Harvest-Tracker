import { dashboardPeriod } from "../lib/dashboardPeriod.js";
import {
  findDashboardHarvestTotals,
  findDashboardSummary,
} from "../repositories/dashboardRepository.js";
import { inTransaction } from "../repositories/executor.js";

export async function getDashboardSummary(userId: string, timeZone: string) {
  const period = dashboardPeriod(timeZone);
  return inTransaction(
    async (tx) => {
      const dashboard = await findDashboardSummary(tx, userId);
      if (dashboard.gardenCount === 0) return dashboard;
      const harvests = await findDashboardHarvestTotals(tx, userId, period);
      return { ...dashboard, ...harvests };
    },
    {
      isolationLevel: "repeatable read",
      accessMode: "read only",
    },
  );
}
