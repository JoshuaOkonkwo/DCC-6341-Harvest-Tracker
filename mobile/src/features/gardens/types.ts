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

// A garden belongs to one person (ownerUserId) or to one organization (organizationId). capabilities
// is what the signed-in person may do on it, so a screen can leave out actions they can't use. The
// API enforces them either way.
export type Garden = {
  id: string;
  name: string;
  description: string | null;
  ownerUserId: string | null;
  organizationId: string | null;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  capabilities: string[];
};

export type GardenBed = {
  id: string;
  gardenId: string;
  name: string;
  description: string | null;
  // Stable, and independent of the name, so a QR code keeps working after a rename.
  qrIdentifier: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};

// One bed on its own also says what the signed-in person may do on its garden.
export type GardenBedDetail = GardenBed & { capabilities: string[] };
