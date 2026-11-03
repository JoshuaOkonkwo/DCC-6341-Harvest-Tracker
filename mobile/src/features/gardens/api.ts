import { apiRequest, type Page } from "@/lib/api";

import type { Garden, GardenBed, GardenBedDetail, GardenOverride } from "./types";

export function listGardenOverrides(gardenId: string) {
  return apiRequest<Page<GardenOverride>>(`/gardens/${gardenId}/permissions`);
}

export function setGardenOverride(gardenId: string, membershipId: string, roleId: string) {
  return apiRequest<GardenOverride>(`/gardens/${gardenId}/permissions/${membershipId}`, {
    method: "PUT",
    body: { roleId },
  });
}

export function removeGardenOverride(gardenId: string, membershipId: string) {
  return apiRequest<void>(`/gardens/${gardenId}/permissions/${membershipId}`, {
    method: "DELETE",
  });
}

// Every garden the person can see, or only one organization's when organizationId is given.
export function listGardens(options: { cursor?: string; organizationId?: string } = {}) {
  return apiRequest<Page<Garden>>("/gardens", {
    query: { cursor: options.cursor, organizationId: options.organizationId },
  });
}

export function getGarden(gardenId: string) {
  return apiRequest<Garden>(`/gardens/${gardenId}`);
}

// A personal garden, or an organization's when organizationId is given. Creating one for an
// organization takes manage_members there.
export function createGarden(input: {
  name: string;
  description?: string;
  organizationId?: string;
}) {
  return apiRequest<Garden>("/gardens", { method: "POST", body: input });
}

export function listGardenBeds(gardenId: string, options: { cursor?: string } = {}) {
  return apiRequest<Page<GardenBed>>(`/gardens/${gardenId}/garden-beds`, {
    query: { cursor: options.cursor },
  });
}

export function createGardenBed(gardenId: string, input: { name: string; description?: string }) {
  return apiRequest<GardenBedDetail>(`/gardens/${gardenId}/garden-beds`, {
    method: "POST",
    body: input,
  });
}

export function getGardenBed(gardenBedId: string) {
  return apiRequest<GardenBedDetail>(`/garden-beds/${gardenBedId}`);
}

// The bed a scanned QR code names. A bed the person can't see is a 404, the same as one that
// doesn't exist.
export function getGardenBedByQrIdentifier(qrIdentifier: string) {
  return apiRequest<GardenBedDetail>(`/garden-beds/qr/${encodeURIComponent(qrIdentifier)}`);
}

// A field left out stays as it is. A null description clears it.
export function updateGardenBed(
  gardenBedId: string,
  changes: { name?: string; description?: string | null },
) {
  return apiRequest<GardenBedDetail>(`/garden-beds/${gardenBedId}`, {
    method: "PATCH",
    body: changes,
  });
}

export function deleteGardenBed(gardenBedId: string) {
  return apiRequest<void>(`/garden-beds/${gardenBedId}`, { method: "DELETE" });
}
