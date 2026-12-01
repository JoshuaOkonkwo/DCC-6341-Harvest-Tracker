export type YieldAmount = {
  quantity: string | null;
  excludedCount: number;
};

export type CurrentYield = {
  unit: string | null;
  units: string[];
  baselineUnits: string[];
  current: YieldAmount;
};

export type YieldBaseline =
  | { kind: "manual"; quantity: string; unit: string }
  | { kind: "historical"; plantingId: string };

export type HistoricalYieldChoice = {
  id: string;
  cropName: string;
  variety: string | null;
  plantedAt: string;
  gardenName: string;
  bedName: string;
};

export type YieldComparison = {
  unit: string;
  current: YieldAmount;
  baseline: YieldAmount;
  difference: string;
};
