import { apiRequest, type Page } from "@/lib/api";

import type { ObservationValues } from "./observation-form";
import type { GrowthObservation } from "./types";

// Most recently observed first.
export function listObservations(plantingId: string, options: { cursor?: string } = {}) {
  return apiRequest<Page<GrowthObservation>>(`/plantings/${plantingId}/observations`, {
    query: { cursor: options.cursor },
  });
}

// Saves the observation, its measurements, and its photos together, or none of them. Each photo must
// already be sent for this planting (sendPhotoFile in plantings/api.ts); storedFileIds are in the
// order the photos should show.
export function createObservation(
  plantingId: string,
  values: ObservationValues,
  storedFileIds: string[] = [],
) {
  return apiRequest<GrowthObservation>(`/plantings/${plantingId}/observations`, {
    method: "POST",
    body: {
      observedAt: values.observedAt,
      ...(values.notes === undefined ? {} : { notes: values.notes }),
      measurements: values.measurements,
      ...(storedFileIds.length > 0
        ? { photos: storedFileIds.map((storedFileId) => ({ storedFileId })) }
        : {}),
    },
  });
}
