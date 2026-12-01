import { apiRequest } from "@/lib/api";
import { sendToStorage } from "@/lib/storage-upload";
import type { UploadImageType } from "@/lib/upload-image";

import type {
  Invite,
  InviteExpiry,
  InviteLookup,
  JoinResult,
  Member,
  Membership,
  Organization,
  OrganizationType,
  OrganizationView,
  Page,
  Role,
} from "./types";

export type OrganizationPicture = "banner" | "logo";

// A cropped picture on this device, ready to upload.
export type PictureFile = {
  uri: string;
  filename: string;
  mediaType: UploadImageType;
  byteSize: number;
};

// Sets an organization's banner or logo in three steps (see "File interface" in docs/api.md): ask
// the API where to send the file, send it straight to Storage, then ask the API to use it. Returns
// the organization with links to its pictures.
export async function uploadOrganizationPicture(
  organizationId: string,
  picture: OrganizationPicture,
  file: PictureFile,
) {
  const { storedFileId, uploadUrl } = await apiRequest<{ storedFileId: string; uploadUrl: string }>(
    `/organizations/${organizationId}/picture-uploads`,
    {
      method: "POST",
      body: { filename: file.filename, mediaType: file.mediaType, byteSize: file.byteSize },
    },
  );
  await sendToStorage(uploadUrl, file);
  return apiRequest<OrganizationView>(`/organizations/${organizationId}/${picture}`, {
    method: "PUT",
    body: { storedFileId },
  });
}

// Takes the banner or logo away. Returns the organization.
export function removeOrganizationPicture(organizationId: string, picture: OrganizationPicture) {
  return apiRequest<OrganizationView>(`/organizations/${organizationId}/${picture}`, {
    method: "DELETE",
  });
}

// The organizations the person is an active member of, newest first.
export function listOrganizations(options: { cursor?: string } = {}) {
  return apiRequest<Page<OrganizationView>>("/organizations", {
    query: { cursor: options.cursor },
  });
}

export function getOrganization(organizationId: string) {
  return apiRequest<OrganizationView>(`/organizations/${organizationId}`);
}

// The person who creates it becomes its manager. A field left undefined isn't sent.
export function createOrganization(input: {
  name: string;
  organizationType: OrganizationType;
  description?: string;
  isPublic: boolean;
  memberLimit?: number;
}) {
  return apiRequest<Organization>("/organizations", { method: "POST", body: input });
}

// A field left out stays as it is. A null description clears it, and a null member limit removes
// the limit.
export function updateOrganization(
  organizationId: string,
  changes: {
    name?: string;
    description?: string | null;
    organizationType?: OrganizationType;
    isPublic?: boolean;
    memberLimit?: number | null;
    color?: string;
  },
) {
  return apiRequest<Organization>(`/organizations/${organizationId}`, {
    method: "PATCH",
    body: changes,
  });
}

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

// Working invites only, unless `all` adds the revoked, expired, and used-up ones.
export function listInvites(
  organizationId: string,
  options: { cursor?: string; all?: boolean } = {},
) {
  return apiRequest<Page<Invite>>(`/organizations/${organizationId}/invites`, {
    query: { cursor: options.cursor, status: options.all ? "all" : undefined },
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

// The code goes in the request's body, not its address, because a code is a secret.
export function lookUpInvite(token: string) {
  return apiRequest<InviteLookup>("/organization-invites/lookup", {
    method: "POST",
    body: { token },
  });
}

// Takes either kind of code: it joins the organization, or one of its classes.
export function redeemInvite(token: string) {
  return apiRequest<JoinResult>("/organization-invites/redeem", {
    method: "POST",
    body: { token },
  });
}

export function leaveOrganization(organizationId: string) {
  return apiRequest<void>(`/organizations/${organizationId}/membership`, { method: "DELETE" });
}

// Only the owner can. The new owner is given the top role.
export function transferOwnership(organizationId: string, membershipId: string) {
  return apiRequest<Membership>(`/organizations/${organizationId}/transfer-ownership`, {
    method: "POST",
    body: { membershipId },
  });
}

export function listRoles(organizationId: string) {
  return apiRequest<Page<Role>>(`/organizations/${organizationId}/roles`);
}

export type OrganizationMonth = {
  from: string;
  harvests: number;
  observations: number;
  plantings: number;
};

// What the organization's gardens recorded this calendar month, counting only gardens the person
// can see.
export function getOrganizationMonth(organizationId: string) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  return apiRequest<OrganizationMonth>(`/organizations/${organizationId}/this-month`, {
    query: { timeZone },
  });
}
