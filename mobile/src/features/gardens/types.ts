// A member's own access on one garden, replacing the role they hold across the organization. A null
// role means no access.
export type GardenOverride = {
  membershipId: string;
  userId: string;
  firstName: string;
  lastName: string;
  roleId: string | null;
  roleName: string | null;
  createdAt: string;
};

// A garden belongs to one person (ownerUserId) or to one organization (organizationId).
// capabilities is what the signed-in person may do in it, so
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
  // A card colour key (constants/card-colors.ts), or null until someone picks one: the app then
  // works one out from the id (gardenColor).
  color: string | null;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  capabilities: string[];
  // The organization's name, for its members. Null for a personal garden, and for someone who sees
  // an organization's public garden without being a member.
  organizationName: string | null;
};

// A garden as the garden list gives it: also how many beds and unfinished plantings it has.
export type GardenListItem = Garden & {
  bedCount: number;
  currentPlantingCount: number;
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
  // The size of the bed's grid, which its plantings sit on.
  gridRows: number;
  gridColumns: number;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

// A bed as its garden's list of beds gives it: also the cells its unfinished plantings hold.
export type GardenBedListItem = GardenBed & {
  plantedCells: { gridRow: number; gridColumn: number }[];
};

// One bed on its own also says what the signed-in person may do on its garden.
export type GardenBedDetail = GardenBed & { capabilities: string[] };
