import { apiRequest, type Page } from "@/lib/api";

import type {
  CurrentYield,
  HistoricalYieldChoice,
  YieldBaseline,
  YieldComparison,
} from "../../../../shared/yield-comparison";

export function getCurrentYield(plantingId: string, unit?: string) {
  return apiRequest<CurrentYield>(`/plantings/${plantingId}/yield`, { query: { unit } });
}

export function listPreviousYields(plantingId: string, cursor?: string) {
  return apiRequest<Page<HistoricalYieldChoice>>(`/plantings/${plantingId}/yield/history`, {
    query: { cursor },
  });
}

export function compareYield(plantingId: string, unit: string, baseline: YieldBaseline) {
  return apiRequest<YieldComparison>(`/plantings/${plantingId}/yield/comparison`, {
    method: "POST",
    body: { unit, baseline },
  });
}
