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
