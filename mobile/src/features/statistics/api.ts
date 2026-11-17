import { apiRequest } from "@/lib/api";
import type {
  StatisticsChart,
  StatisticsFilters,
  StatisticsOption,
  StatisticsPage,
  StatisticsPlanting,
} from "../../../../shared/statistics";
export type {
  StatisticsChart,
  StatisticsFilters,
  StatisticsOption,
  StatisticsPage,
  StatisticsPlanting,
};
export function getStatistics(
  kind: "growth" | "harvests",
  filters: StatisticsFilters,
  signal?: AbortSignal,
) {
  return apiRequest<StatisticsChart>(`/statistics/${kind}`, { query: { ...filters }, signal });
}
export function listStatisticsChoices(
  kind: "gardens" | "crops" | "plantings",
  query: { gardenId?: string; crop?: string; q?: string; cursor?: string; limit?: number },
  signal?: AbortSignal,
) {
  return apiRequest<StatisticsPage<StatisticsOption | StatisticsPlanting>>(`/statistics/${kind}`, {
    query,
    signal,
  });
}
