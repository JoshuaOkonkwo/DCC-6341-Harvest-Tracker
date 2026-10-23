import { apiRequest, type Page } from "@/lib/api";

import type { GardenOverride } from "./types";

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
