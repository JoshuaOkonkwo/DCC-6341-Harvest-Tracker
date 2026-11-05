import { findDashboardSummary } from "../repositories/dashboardRepository.js";
import type { DashboardSummary } from "../types/dashboard.js";

export async function getDashboardSummary(
  userId: string,
  timeZone: string,
): Promise<DashboardSummary> {
  const dashboard = await findDashboardSummary(userId, timeZone);

  if (dashboard.gardenCount === 0) {
    return {
      ...dashboard,
      gardenSnapshot: null,
      todayHarvests: [],
      weeklyYield: [],
      community: null,
    };
  }

  return dashboard;
}
