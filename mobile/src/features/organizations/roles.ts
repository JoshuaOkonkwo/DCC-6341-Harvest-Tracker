import type { Role } from "./types";

// Roles for a member or an invite.
export function membershipRolesOf(roles: Role[] | undefined) {
  return (roles ?? []).filter((role) => role.kind === "membership");
}

// Access levels (Viewer, Contributor) that can be given on a single garden.
export function accessLevelsOf(roles: Role[] | undefined) {
  return (roles ?? []).filter((role) => role.kind === "access");
}

export function roleOptions(roles: Role[]) {
  return roles.map((role) => ({ value: role.id, label: role.name, description: role.description }));
}
