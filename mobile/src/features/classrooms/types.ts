// Shapes the API returns. See docs/api.md, Classrooms.

import type { InviteBase } from "@/features/organizations/types";

export type { Page } from "@/lib/api";

export type ClassroomRole = "educator" | "student";
export type ClassroomScope = "mine" | "all" | "archived";

// What someone may do with a class. The app hides the rest; the API checks each one itself.
export type ClassroomAction =
  | "edit"
  | "archive"
  | "delete"
  | "view_students"
  | "manage_students"
  | "manage_educators"
  | "manage_gardens"
  | "manage_activities";

export type Person = { userId: string; firstName: string; lastName: string };

// A class as the list returns it.
export type ClassroomSummary = {
  id: string;
  organizationId: string;
  name: string;
  sectionLabel: string | null;
  description: string | null;
  color: string;
  status: "active" | "archived";
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  educators: Person[];
  studentCount: number;
  // The signed-in person's place in the class, or null when they aren't in it.
  myRole: ClassroomRole | null;
};

// One class, with what the signed-in person may do with it.
export type Classroom = ClassroomSummary & { actions: ClassroomAction[] };

export type ClassroomMember = Person & {
  id: string;
  organizationMembershipId: string;
  role: ClassroomRole;
};

// A member of the organization who could be added to the class.
export type Candidate = Person & { organizationMembershipId: string; roleName: string };

export type ClassroomGarden = {
  id: string;
  name: string;
  description: string | null;
  // Only for the class's educators and Managers: how many of its students can't record
  // observations there, because classes don't give access.
  studentsWhoCantRecord?: number;
};

// A code for joining the class as a student. It has no role, unlike an organization's invite.
export type ClassroomInvite = InviteBase & { classroomId: string };
