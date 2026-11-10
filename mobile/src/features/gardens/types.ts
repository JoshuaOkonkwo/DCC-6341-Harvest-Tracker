// A member's role on one garden, replacing the role they hold across the organization.
export type GardenOverride = {
  membershipId: string;
  userId: string;
  firstName: string;
  lastName: string;
  roleId: string;
  roleName: string;
  createdAt: string;
};

// A garden belongs to one person (ownerUserId) or to one organization (organizationId). Its beds sit
// on a grid of gridRows by gridColumns. capabilities is what the signed-in person may do in it, so
// a screen can leave out actions they can't use: edit_garden to edit or delete the garden itself,
// and manage_permissions to change who can access it. The API enforces them either way. A public
// garden can be viewed by anyone signed in who has its link.
export type Garden = {
  id: string;
  name: string;
  description: string | null;
  ownerUserId: string | null;
  organizationId: string | null;
  isPublic: boolean;
  gridRows: number;
  gridColumns: number;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  capabilities: string[];
};

// What everyone holding a role gets on one garden. override is null when the role uses its access
// across the organization; an override whose accessRoleId is null means no access.
export type GardenRoleAccess = {
  roleId: string;
  roleName: string;
  override: { accessRoleId: string | null; accessRoleName: string | null } | null;
  canChange: boolean;
};

export type GardenBed = {
  id: string;
  gardenId: string;
  name: string;
  description: string | null;
  // Stable, and independent of the name, so a QR code keeps working after a rename.
  qrIdentifier: string;
  // The bed's cell in its garden's grid, counted from 1. Every bed has one.
  gridRow: number;
  gridColumn: number;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

// One bed on its own also says what the signed-in person may do on its garden.
export type GardenBedDetail = GardenBed & { capabilities: string[] };
