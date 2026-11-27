import { File } from "expo-file-system";

import { apiRequest, ApiError, type Page } from "@/lib/api";

import type { PlantingChanges, PlantingValues } from "./planting-form";
import type { PickedPhoto } from "./photo-picker";
import type { Planting, PlantingDetail, PlantingPhoto } from "./types";

export function listPlantings(
  gardenBedId: string,
  options: { cursor?: string; limit?: number } = {},
) {
  return apiRequest<Page<Planting>>(`/garden-beds/${gardenBedId}/plantings`, {
    query: { cursor: options.cursor, limit: options.limit },
  });
}

// gridRow and gridColumn are the empty cell of the bed's grid the planting goes in.
export function createPlanting(
  gardenBedId: string,
  input: PlantingValues & { gridRow: number; gridColumn: number },
) {
  return apiRequest<PlantingDetail>(`/garden-beds/${gardenBedId}/plantings`, {
    method: "POST",
    body: input,
  });
}

export function getPlanting(plantingId: string) {
  return apiRequest<PlantingDetail>(`/plantings/${plantingId}`);
}

// status "completed" finishes the planting and frees its cell; "active" reopens it, which needs its
// cell free.
export function updatePlanting(
  plantingId: string,
  changes: PlantingChanges & { status?: "active" | "completed" },
) {
  return apiRequest<PlantingDetail>(`/plantings/${plantingId}`, {
    method: "PATCH",
    body: changes,
  });
}

// Moves several of a bed's unfinished plantings at once, so they can swap or go round. Nothing
// changes unless every move fits. Returns the bed's unfinished plantings.
export type PlantingPosition = { plantingId: string; gridRow: number; gridColumn: number };

export function movePlantings(
  gardenBedId: string,
  moves: PlantingPosition[],
  expectedPositions: PlantingPosition[],
) {
  return apiRequest<Page<Planting>>(`/garden-beds/${gardenBedId}/planting-positions`, {
    method: "PATCH",
    body: { moves, expectedPositions },
  });
}

// Deletes the planting and everything recorded on it, including its photos.
export function deletePlanting(plantingId: string) {
  return apiRequest<void>(`/plantings/${plantingId}`, { method: "DELETE" });
}

// Oldest first. `limit` is how many to a page: 1 to 100, 20 unless given.
export function listPlantingPhotos(
  plantingId: string,
  options: { cursor?: string; limit?: number } = {},
) {
  return apiRequest<Page<PlantingPhoto>>(`/plantings/${plantingId}/photos`, {
    query: { cursor: options.cursor, limit: options.limit },
  });
}

export function deletePlantingPhoto(photoId: string) {
  return apiRequest<void>(`/photos/${photoId}`, { method: "DELETE" });
}

// Adding a photo takes three steps (see "File interface" in docs/api.md): ask the API where to
// send the file, send it straight to Storage, then ask the API to attach it.
export async function uploadPlantingPhoto(plantingId: string, photo: PickedPhoto) {
  const storedFileId = await sendPhotoFile(plantingId, photo);

  await apiRequest(`/plantings/${plantingId}/photos`, {
    method: "POST",
    body: { storedFileId },
  });
}

// The first two steps: the file is stored for the planting but not attached to anything yet.
// Returns its storedFileId, for attaching it to the planting or to one of its observations.
export async function sendPhotoFile(plantingId: string, photo: PickedPhoto) {
  const { storedFileId, uploadUrl } = await apiRequest<{ storedFileId: string; uploadUrl: string }>(
    `/plantings/${plantingId}/photo-uploads`,
    {
      method: "POST",
      body: { filename: photo.filename, mediaType: photo.mediaType, byteSize: photo.byteSize },
    },
  );
  await sendFile(uploadUrl, photo);
  return storedFileId;
}

async function sendFile(uploadUrl: string, photo: PickedPhoto) {
  const failed = new ApiError(0, "The photo couldn't be uploaded. Check your connection.");
  let status: number;
  try {
    const result = await new File(photo.uri).upload(uploadUrl, {
      httpMethod: "PUT",
      headers: { "Content-Type": photo.mediaType },
    });
    status = result.status;
  } catch {
    throw failed;
  }
  if (status < 200 || status >= 300) throw failed;
}
