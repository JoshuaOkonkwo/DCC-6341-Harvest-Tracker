import { apiRequest } from "@/lib/api";

import type { Invite, InviteExpiry, Member, Membership, Page, Role } from "./types";

export function listMembers(
  organizationId: string,
  options: { cursor?: string; status?: "removed" } = {},
) {
  return apiRequest<Page<Member>>(`/organizations/${organizationId}/members`, {
    query: { cursor: options.cursor, status: options.status },
  });
}

export function changeMemberRole(membershipId: string, roleId: string) {
  return apiRequest<Membership>(`/organization-members/${membershipId}`, {
    method: "PATCH",
    body: { roleId },
  });
}

export function reinstateMember(membershipId: string) {
  return apiRequest<Membership>(`/organization-members/${membershipId}`, {
    method: "PATCH",
    body: { status: "active" },
  });
}

export function removeMember(membershipId: string) {
  return apiRequest<void>(`/organization-members/${membershipId}`, { method: "DELETE" });
}

export function listInvites(organizationId: string, options: { cursor?: string } = {}) {
  return apiRequest<Page<Invite>>(`/organizations/${organizationId}/invites`, {
    query: { cursor: options.cursor },
  });
}

export function createInvite(
  organizationId: string,
  input: { roleId: string; expiresIn: InviteExpiry; maxUses?: number },
) {
  return apiRequest<{
    id: string;
    token: string;
    expiresAt: string | null;
    maxUses: number | null;
  }>(`/organizations/${organizationId}/invites`, { method: "POST", body: input });
}

export function revokeInvite(inviteId: string) {
  return apiRequest<void>(`/organization-invites/${inviteId}`, { method: "DELETE" });
}

export function listRoles(organizationId: string) {
  return apiRequest<Page<Role>>(`/organizations/${organizationId}/roles`);
}
