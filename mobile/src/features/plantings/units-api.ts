import { apiRequest } from "@/lib/api";

export type UsedUnit = { unit: string; count: number };

// Units already used on plantings: in the bed's own garden, and in the other gardens of the same
// owner (the organization's, or the person's own) that the caller can see. Most used first.
export type UsedUnits = { thisGarden: UsedUnit[]; elsewhere: UsedUnit[] };

export function listUsedUnits(gardenBedId: string) {
  return apiRequest<UsedUnits>(`/garden-beds/${gardenBedId}/units`);
}
