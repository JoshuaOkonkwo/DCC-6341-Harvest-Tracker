import { apiRequest, type Page } from "@/lib/api";

import type {
  Garden,
  GardenBedDetail,
  GardenBedListItem,
  GardenListItem,
  GardenOverride,
  GardenRoleAccess,
} from "./types";

export function listGardenOverrides(gardenId: string) {
  return apiRequest<Page<GardenOverride>>(`/gardens/${gardenId}/permissions`);
}

// A null role takes the garden away from the member.
export function setGardenOverride(gardenId: string, membershipId: string, roleId: string | null) {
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
export function listGardenRoleAccess(gardenId: string) {
  return apiRequest<Page<GardenRoleAccess>>(`/gardens/${gardenId}/role-access`);
}

// accessRoleId null takes away the role's access to this garden.
export function setGardenRoleAccess(gardenId: string, roleId: string, accessRoleId: string | null) {
  return apiRequest<GardenRoleAccess>(`/gardens/${gardenId}/role-access/${roleId}`, {
    method: "PUT",
    body: { accessRoleId },
  });
}

// The role goes back to its access across the organization.
export function removeGardenRoleAccess(gardenId: string, roleId: string) {
  return apiRequest<void>(`/gardens/${gardenId}/role-access/${roleId}`, { method: "DELETE" });
}

export function listGardens(options: { cursor?: string; organizationId?: string } = {}) {
  return apiRequest<Page<GardenListItem>>("/gardens", {
    query: { cursor: options.cursor, organizationId: options.organizationId },
  });
}

export function getGarden(gardenId: string) {
  return apiRequest<Garden>(`/gardens/${gardenId}`);
}

// A personal garden, or an organization's when organizationId is given. Creating one for an
// organization takes create_garden there. gridRows and gridColumns are the size of its grid.
export function createGarden(input: {
  name: string;
  description?: string;
  organizationId?: string;
  isPublic?: boolean;
  color?: string;
}) {
  return apiRequest<Garden>("/gardens", { method: "POST", body: input });
}

// A field left out stays as it is. A null description clears it. A garden can't shrink past a bed
// that has been placed on it: the API says which bed to move or delete first.
export function updateGarden(
  gardenId: string,
  changes: {
    name?: string;
    description?: string | null;
    isPublic?: boolean;
    color?: string | null;
  },
) {
  return apiRequest<Garden>(`/gardens/${gardenId}`, { method: "PATCH", body: changes });
}

// Deletes the garden, its beds, and everything recorded in them.
export function deleteGarden(gardenId: string) {
  return apiRequest<void>(`/gardens/${gardenId}`, { method: "DELETE" });
}

export function listGardenBeds(
  gardenId: string,
  options: { cursor?: string; limit?: number } = {},
) {
  return apiRequest<Page<GardenBedListItem>>(`/gardens/${gardenId}/garden-beds`, {
    query: { cursor: options.cursor, limit: options.limit },
  });
}

// gridRows and gridColumns are the size of the bed's grid, which its plantings sit on.
export function createGardenBed(
  gardenId: string,
  input: { name: string; description?: string; gridRows: number; gridColumns: number },
) {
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

// A field left out stays as it is. A null description clears it. A bed's grid can't shrink past an
// unfinished planting: the API says which one to move or delete first.
export function updateGardenBed(
  gardenBedId: string,
  changes: { name?: string; description?: string | null; gridRows?: number; gridColumns?: number },
) {
  return apiRequest<GardenBedDetail>(`/garden-beds/${gardenBedId}`, {
    method: "PATCH",
    body: changes,
  });
}

export function deleteGardenBed(gardenBedId: string) {
  return apiRequest<void>(`/garden-beds/${gardenBedId}`, { method: "DELETE" });
}
