// detail is a garden's organization, for an organization garden.
export type StatisticsOption = {
  id: string;
  label: string;
  detail?: string | null;
};
// label reads "Basil (Genovese), Bed A, Back yard"; the parts are there to lay it out.
export type StatisticsPlanting = StatisticsOption & {
  crop: string;
  gardenId: string;
  plantedAt: string;
  cropName: string;
  variety: string | null;
  gardenName: string;
  bedName: string;
};
export type StatisticsPage<T> = { items: T[]; nextCursor: string | null };
export type StatisticsFilters = {
  gardenId?: string;
  crop?: string;
  plantingIds?: string;
  from: string;
  to: string;
  timeZone: string;
  metric?: string;
  unit?: string;
};
export type StatisticsPoint = {
  date: string;
  endDate: string;
  value: string;
  cumulative?: string;
  count: number;
  observedAt?: string;
  observationId?: string;
};
export type StatisticsSeries = {
  id: string;
  label: string;
  points: StatisticsPoint[];
  latest: string | null;
  change: string | null;
};
export type StatisticsChart = {
  kind: "growth" | "harvests";
  filters: StatisticsFilters;
  bucket: "day" | "week";
  metric: string | null;
  unit: string | null;
  metrics: StatisticsOption[];
  units: string[];
  series: StatisticsSeries[];
  total: string;
  recordCount: number;
  excludedCount: number;
  // For each planting asked for by id: what the caller may record on it.
  plantings: StatisticsPlantingRights[];
};
export type StatisticsPlantingRights = {
  id: string;
  canAddHarvest: boolean;
  canAddObservation: boolean;
};
