import { File } from "expo-file-system";

import { apiRequest, ApiError, type Page } from "@/lib/api";

import type { PlantingChanges, PlantingValues } from "./planting-form";
import type { PickedPhoto } from "./photo-picker";
import type { Planting, PlantingDetail, PlantingPhoto } from "./types";

export function listPlantings(gardenBedId: string, options: { cursor?: string } = {}) {
  return apiRequest<Page<Planting>>(`/garden-beds/${gardenBedId}/plantings`, {
    query: { cursor: options.cursor },
  });
}

export function createPlanting(gardenBedId: string, input: PlantingValues) {
  return apiRequest<PlantingDetail>(`/garden-beds/${gardenBedId}/plantings`, {
    method: "POST",
    body: input,
  });
}

export function getPlanting(plantingId: string) {
  return apiRequest<PlantingDetail>(`/plantings/${plantingId}`);
}

export function updatePlanting(plantingId: string, changes: PlantingChanges) {
  return apiRequest<PlantingDetail>(`/plantings/${plantingId}`, {
    method: "PATCH",
    body: changes,
  });
}

// Deletes the planting and everything recorded on it, including its photos.
export function deletePlanting(plantingId: string) {
  return apiRequest<void>(`/plantings/${plantingId}`, { method: "DELETE" });
}

export function listPlantingPhotos(plantingId: string, options: { cursor?: string } = {}) {
  return apiRequest<Page<PlantingPhoto>>(`/plantings/${plantingId}/photos`, {
    query: { cursor: options.cursor },
  });
}

export function deletePlantingPhoto(photoId: string) {
  return apiRequest<void>(`/photos/${photoId}`, { method: "DELETE" });
}

// Adding a photo takes three steps (see "File interface" in docs/api.md): ask the API where to
// send the file, send it straight to Storage, then ask the API to attach it.
export async function uploadPlantingPhoto(plantingId: string, photo: PickedPhoto) {
  const { storedFileId, uploadUrl } = await apiRequest<{ storedFileId: string; uploadUrl: string }>(
    `/plantings/${plantingId}/photo-uploads`,
    {
      method: "POST",
      body: { filename: photo.filename, mediaType: photo.mediaType, byteSize: photo.byteSize },
    },
  );

  await sendFile(uploadUrl, photo);

  await apiRequest(`/plantings/${plantingId}/photos`, {
    method: "POST",
    body: { storedFileId },
  });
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
