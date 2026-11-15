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

// What someone holding an invite code sees before deciding to join.
export type InviteLookup = {
  organizationId: string;
  organizationName: string;
  organizationType: OrganizationType;
  roleName: string;
  // Every built-in role can see gardens today; the app still doesn't promise gardens when one can't.
  roleCanViewGardens: boolean;
  alreadyMember: boolean;
};

export type InviteExpiry = "1d" | "7d" | "30d" | "never";

export type Invite = {
  id: string;
  token: string;
  roleId: string;
  roleName: string;
  expiresAt: string | null;
  maxUses: number | null;
  useCount: number;
  revokedAt: string | null;
  createdAt: string;
};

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
