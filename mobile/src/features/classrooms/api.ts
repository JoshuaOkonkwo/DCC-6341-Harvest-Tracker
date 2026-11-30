import type { InviteExpiry } from "@/features/organizations/types";
import { apiRequest } from "@/lib/api";

import type {
  Candidate,
  Classroom,
  ClassroomGarden,
  ClassroomInvite,
  ClassroomMember,
  ClassroomRole,
  ClassroomScope,
  ClassroomSummary,
  Page,
} from "./types";

export type NewClassroom = {
  name: string;
  sectionLabel?: string;
  description?: string;
  color: string;
};

// A field left out stays as it is. null clears the section or description.
export type ClassroomChanges = {
  name?: string;
  sectionLabel?: string | null;
  description?: string | null;
  color?: string;
  status?: "active" | "archived";
};

// The person who creates it becomes its first educator.
export function createClassroom(organizationId: string, input: NewClassroom) {
  return apiRequest<Classroom>(`/organizations/${organizationId}/classrooms`, {
    method: "POST",
    body: input,
  });
}

export function listClassrooms(
  organizationId: string,
  options: { scope: ClassroomScope; cursor?: string },
) {
  return apiRequest<Page<ClassroomSummary>>(`/organizations/${organizationId}/classrooms`, {
    query: { scope: options.scope, cursor: options.cursor },
  });
}

export function getClassroom(classroomId: string) {
  return apiRequest<Classroom>(`/classrooms/${classroomId}`);
}

export function updateClassroom(classroomId: string, changes: ClassroomChanges) {
  return apiRequest<Classroom>(`/classrooms/${classroomId}`, { method: "PATCH", body: changes });
}

export function deleteClassroom(classroomId: string) {
  return apiRequest<void>(`/classrooms/${classroomId}`, { method: "DELETE" });
}

export function listClassroomMembers(
  classroomId: string,
  options: { role: ClassroomRole; cursor?: string },
) {
  return apiRequest<Page<ClassroomMember>>(`/classrooms/${classroomId}/members`, {
    query: { role: options.role, cursor: options.cursor },
  });
}

// Members of the organization who aren't in the class and could be added in this role.
export function listClassroomCandidates(
  classroomId: string,
  options: { role: ClassroomRole; cursor?: string },
) {
  return apiRequest<Page<Candidate>>(`/classrooms/${classroomId}/candidates`, {
    query: { role: options.role, cursor: options.cursor },
  });
}

export function addClassroomMembers(
  classroomId: string,
  role: ClassroomRole,
  organizationMembershipIds: string[],
) {
  return apiRequest<{ added: number }>(`/classrooms/${classroomId}/members`, {
    method: "POST",
    body: { role, organizationMembershipIds },
  });
}

export function removeClassroomMember(classroomMembershipId: string) {
  return apiRequest<void>(`/classroom-members/${classroomMembershipId}`, { method: "DELETE" });
}

export function listClassroomGardens(classroomId: string) {
  return apiRequest<Page<ClassroomGarden>>(`/classrooms/${classroomId}/gardens`);
}

export function addClassroomGardens(classroomId: string, gardenIds: string[]) {
  return apiRequest<void>(`/classrooms/${classroomId}/gardens`, {
    method: "POST",
    body: { gardenIds },
  });
}

export function removeClassroomGarden(classroomId: string, gardenId: string) {
  return apiRequest<void>(`/classrooms/${classroomId}/gardens/${gardenId}`, { method: "DELETE" });
}

// Codes for joining as a student, made by the class's educators and Managers. They're redeemed
// through the same lookup and redeem calls as an organization's (see organizations/api.ts).
// Working codes only, unless `all` adds the revoked, expired, and used-up ones.
export function listClassroomInvites(
  classroomId: string,
  options: { cursor?: string; all?: boolean } = {},
) {
  return apiRequest<Page<ClassroomInvite>>(`/classrooms/${classroomId}/invites`, {
    query: { cursor: options.cursor, status: options.all ? "all" : undefined },
  });
}

export function createClassroomInvite(
  classroomId: string,
  input: { expiresIn: InviteExpiry; maxUses?: number },
) {
  return apiRequest<ClassroomInvite>(`/classrooms/${classroomId}/invites`, {
    method: "POST",
    body: input,
  });
}

export function revokeClassroomInvite(classroomId: string, inviteId: string) {
  return apiRequest<void>(`/classrooms/${classroomId}/invites/${inviteId}`, { method: "DELETE" });
}
