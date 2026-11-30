// Shapes the API returns. See docs/api.md.

export type { Page } from "@/lib/api";

export type OrganizationType = "standard" | "educational";

// What creating or changing an organization returns.
export type Organization = {
  id: string;
  name: string;
  description: string | null;
  organizationType: OrganizationType;
  isPublic: boolean;
  memberLimit: number | null;
  // A card colour key (constants/card-colors.ts), or null until a manager picks one: the app then
  // works one out from the id (organizationColor).
  color: string | null;
  // Has every permission, can't leave or be removed, and can hand the organization to someone else.
  ownerUserId: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

// An organization as one of its members sees it: with how many seats are taken (invited and active
// members, which is what the member limit counts), and the caller's own role and its capabilities.
export type OrganizationView = Organization & {
  memberCount: number;
  isOwner: boolean;
  role: { id: string; name: string };
  capabilities: string[];
  // Short-lived links to the pictures a manager uploaded, or null for none. See organization-art.tsx.
  bannerUrl: string | null;
  logoUrl: string | null;
};

export type MembershipStatus = "invited" | "active" | "removed";

export type Member = {
  membershipId: string;
  userId: string;
  firstName: string;
  lastName: string;
  roleId: string;
  roleName: string;
  status: MembershipStatus;
  joinedAt: string | null;
  isOwner: boolean;
  // Whether the signed-in person may change or remove this member: only people below them.
  canChange: boolean;
};

// What a role change, removal, or reinstatement returns.
export type Membership = {
  id: string;
  organizationId: string;
  userId: string;
  status: MembershipStatus;
  roleId: string;
  roleName: string;
};

// What someone holding an invite code sees before deciding to join. `kind` says whether the code
// joins the organization or one of its classes; both kinds go in the same box.
export type OrganizationInviteLookup = {
  kind: "organization";
  organizationId: string;
  organizationName: string;
  organizationType: OrganizationType;
  // A link to view the organization's logo, or null when it has none.
  logoUrl: string | null;
  roleName: string;
  // Every built-in role can see gardens today; the app still doesn't promise gardens when one can't.
  roleCanViewGardens: boolean;
  alreadyMember: boolean;
};

// A class code joins a class of an organization the person is already in, as a student.
export type ClassroomInviteLookup = {
  kind: "classroom";
  organizationId: string;
  organizationName: string;
  classroomId: string;
  classroomName: string;
  sectionLabel: string | null;
  color: string;
  // The organization's logo, as for an organization's code.
  logoUrl: string | null;
  educators: { firstName: string; lastName: string }[];
  // In the class already, as a student or an educator.
  alreadyMember: boolean;
};

export type InviteLookup = OrganizationInviteLookup | ClassroomInviteLookup;

// What joining with a code answers: the organization membership, or the place in the class.
export type JoinResult =
  | (Membership & { kind: "organization" })
  | {
      kind: "classroom";
      organizationId: string;
      classroomId: string;
      role: "educator" | "student";
    };

export type InviteExpiry = "1d" | "7d" | "30d" | "never";

// What every invite has, an organization's or a class's.
export type InviteBase = {
  id: string;
  token: string;
  expiresAt: string | null;
  maxUses: number | null;
  useCount: number;
  revokedAt: string | null;
  createdAt: string;
};

export type Invite = InviteBase & { roleId: string; roleName: string };

// A fixed role, highest rank first in a list. membership: a member can hold it. accessLevel: it can
// be given on a single garden. assignable: the signed-in person may give it (up to their own rank).
export type Role = {
  id: string;
  name: string;
  description: string;
  membership: boolean;
  accessLevel: boolean;
  assignable: boolean;
};
