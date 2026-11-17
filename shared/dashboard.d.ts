export type HarvestTotal = {
  cropName: string;
  quantity: number;
  unit: string;
};

export type YieldTotal = {
  quantity: number;
  unit: string;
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
  todayHarvests: HarvestTotal[];
  weeklyYield: YieldTotal[];
  community: {
    id: string;
    name: string;
    memberCount: number;
    gardenCount: number;
  } | null;
};
