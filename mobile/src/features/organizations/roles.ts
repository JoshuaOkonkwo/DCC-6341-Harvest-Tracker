import type { Role } from "./types";

// Roles the signed-in person may give a member or an invite.
export function membershipRolesOf(roles: Role[] | undefined) {
  return (roles ?? []).filter((role) => role.membership && role.assignable);
}

// Access levels (Viewer, Contributor) the signed-in person may give on a single garden.
export function accessLevelsOf(roles: Role[] | undefined) {
  return (roles ?? []).filter((role) => role.accessLevel && role.assignable);
}

export function roleOptions(roles: Role[]) {
  return roles.map((role) => ({ value: role.id, label: role.name, description: role.description }));
}
