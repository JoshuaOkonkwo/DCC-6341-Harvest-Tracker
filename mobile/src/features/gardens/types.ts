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
// a screen can leave out actions they can't use. canManage is whether they may edit or delete the
// garden itself (its owner, or a Manager or Educator of its organization); it is only sent when one
// garden is asked for, not in a list. The API enforces both either way.
export type Garden = {
  id: string;
  name: string;
  description: string | null;
  ownerUserId: string | null;
  organizationId: string | null;
  gridRows: number;
  gridColumns: number;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  capabilities: string[];
  canManage?: boolean;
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
