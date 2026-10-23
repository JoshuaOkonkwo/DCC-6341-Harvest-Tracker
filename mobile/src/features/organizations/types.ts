// Shapes the API returns. See docs/api.md.

export type { Page } from "@/lib/api";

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
