import { apiRequest } from "@/lib/api";

import type { GrowthStage, Milestone, PlantingStages } from "./types";

export function listMilestones(plantingId: string) {
  return apiRequest<PlantingStages>(`/plantings/${plantingId}/milestones`);
}

// Marks a stage the planting reached. reachedAt is an ISO date-time. The person who marks it has
// seen its congratulation, so it won't pop up for them again.
export function markStage(plantingId: string, stage: GrowthStage, reachedAt: string) {
  return apiRequest<Milestone>(`/plantings/${plantingId}/milestones`, {
    method: "POST",
    body: { stage, reachedAt },
  });
}

// Unmarks a stage marked by mistake.
export function unmarkMilestone(milestoneId: string) {
  return apiRequest<void>(`/milestones/${milestoneId}`, { method: "DELETE" });
}

// Records that the signed-in person has seen every congratulation on the planting.
export function recordMilestoneViews(plantingId: string) {
  return apiRequest<void>(`/plantings/${plantingId}/milestone-views`, { method: "POST" });
}
