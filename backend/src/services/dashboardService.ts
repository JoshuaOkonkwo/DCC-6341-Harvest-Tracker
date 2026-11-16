import { findDashboardSummary } from "../repositories/dashboardRepository.js";
import { inTransaction } from "../repositories/executor.js";

export async function getDashboardSummary(userId: string, _timeZone: string) {
  return inTransaction((tx) => findDashboardSummary(tx, userId), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}
