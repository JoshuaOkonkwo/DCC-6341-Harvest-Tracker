export type YieldTotal = {
  quantity: number;
  unit: string;
};

// The most recent harvest in the caller's personal gardens.
export type LatestHarvest = {
  id: string;
  plantingId: string;
  cropName: string;
  variety: string | null;
  quantity: number;
  unit: string;
  // The calendar day, YYYY-MM-DD.
  harvestedOn: string;
  gardenName: string;
  bedName: string;
};

// The newest thing the caller recorded in a garden of the organization.
export type OrganizationActivity = {
  kind: "planting" | "observation" | "harvest" | "stage";
  cropName: string;
  // When it was recorded, an ISO 8601 timestamp.
  at: string;
};

// The organization the caller was most recently active in, as it is for them.
export type DashboardOrganization = {
  id: string;
  name: string;
  roleName: string;
  isOwner: boolean;
  memberCount: number;
  // Gardens whose role lets the caller record in them (add observations).
  workGardenCount: number;
  // Gardens the caller can see but not record in.
  viewOnlyGardenCount: number;
  lastActivity: OrganizationActivity | null;
};

export type DashboardSummary = {
  profile: {
    firstName: string;
    lastName: string;
  };
  gardenCount: number;
  gardenSnapshot: {
    id: string;
    name: string;
    plantCount: number;
  } | null;
  latestHarvest: LatestHarvest | null;
  weeklyYield: YieldTotal[];
  organizationCount: number;
  community: DashboardOrganization | null;
};
