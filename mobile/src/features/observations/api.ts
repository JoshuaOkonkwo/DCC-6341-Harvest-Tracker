import { apiRequest, type Page } from "@/lib/api";

import type { ObservationChanges, ObservationValues } from "./observation-form";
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

export function getObservation(observationId: string) {
  return apiRequest<GrowthObservation>(`/observations/${observationId}`);
}

// Sends only what changed (see observationChangesFrom). null clears the notes.
export function updateObservation(observationId: string, changes: ObservationChanges) {
  return apiRequest<GrowthObservation>(`/observations/${observationId}`, {
    method: "PATCH",
    body: changes,
  });
}

// Deletes the observation, its measurements, and its photos.
export function deleteObservation(observationId: string) {
  return apiRequest<void>(`/observations/${observationId}`, { method: "DELETE" });
}
