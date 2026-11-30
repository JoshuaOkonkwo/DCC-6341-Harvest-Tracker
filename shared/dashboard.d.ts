export type YieldTotal = {
  quantity: number;
  unit: string;
};

// One day of this week's harvests by weight in the caller's personal gardens, converted to kg.
// Every day from Sunday to today is listed, with 0 on days without one.
export type DailyYield = {
  // The calendar day, YYYY-MM-DD.
  day: string;
  kg: number;
};

// The planting the caller most recently recorded something on (planted it, or added an observation,
// harvest, or growth stage) in one of the gardens they were most recently active in. Unfinished, in
// a garden they can still see.
export type RecentPlanting = {
  id: string;
  cropName: string;
  variety: string | null;
  bedName: string;
  gardenId: string;
  gardenName: string;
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
  // A link to view the organization's logo, or null when it has none.
  logoUrl: string | null;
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
  dailyYield: DailyYield[];
  // One for each of up to three gardens, the most recently active first.
  recentPlantings: RecentPlanting[];
  organizationCount: number;
  community: DashboardOrganization | null;
};
