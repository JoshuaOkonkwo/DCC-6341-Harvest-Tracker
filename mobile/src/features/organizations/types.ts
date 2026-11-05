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
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

// An organization as one of its members sees it: with how many seats are taken (invited and active
// members, which is what the member limit counts), and the caller's own role and its capabilities.
export type OrganizationView = Organization & {
  memberCount: number;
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

// `membership` roles are for a member or an invite, `access` roles (Viewer, Contributor) for a garden.
export type Role = {
  id: string;
  name: string;
  description: string;
  kind: "membership" | "access";
};
