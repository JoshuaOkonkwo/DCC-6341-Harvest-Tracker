import { apiRequest } from "@/lib/api";
import type { DashboardSummary } from "./types";
export function getDashboard(signal?: AbortSignal): Promise<DashboardSummary> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  return apiRequest<DashboardSummary>("/dashboard", { query: { timeZone }, signal });
}
