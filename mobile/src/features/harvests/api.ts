import { apiRequest, type Page } from "@/lib/api";

import type { HarvestChanges, HarvestValues } from "./harvest-form";
import type { Harvest } from "./types";

// Most recently harvested first.
export function listHarvests(plantingId: string, options: { cursor?: string } = {}) {
  return apiRequest<Page<Harvest>>(`/plantings/${plantingId}/harvests`, {
    query: { cursor: options.cursor },
  });
}

// Saves the harvest and its photos together, or neither. Each photo must already be sent for this
// planting (sendPhotoFile in plantings/api.ts); storedFileIds are in the order the photos should
// show.
export function createHarvest(
  plantingId: string,
  values: HarvestValues,
  storedFileIds: string[] = [],
) {
  return apiRequest<Harvest>(`/plantings/${plantingId}/harvests`, {
    method: "POST",
    body: {
      harvestedAt: values.harvestedAt,
      yieldQuantity: values.yieldQuantity,
      yieldUnit: values.yieldUnit,
      ...(values.destination === undefined ? {} : { destination: values.destination }),
      ...(values.notes === undefined ? {} : { notes: values.notes }),
      ...(storedFileIds.length > 0
        ? { photos: storedFileIds.map((storedFileId) => ({ storedFileId })) }
        : {}),
    },
  });
}

export function getHarvest(harvestId: string) {
  return apiRequest<Harvest>(`/harvests/${harvestId}`);
}

// Sends only what changed (see harvestChangesFrom). null clears where it went and the notes.
export function updateHarvest(harvestId: string, changes: HarvestChanges) {
  return apiRequest<Harvest>(`/harvests/${harvestId}`, { method: "PATCH", body: changes });
}

// Deletes the harvest and its photos.
export function deleteHarvest(harvestId: string) {
  return apiRequest<void>(`/harvests/${harvestId}`, { method: "DELETE" });
}
