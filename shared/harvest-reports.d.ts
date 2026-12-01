export type HarvestReportFormat = "csv" | "xlsx";

export type HarvestImportMode = "new" | "replace";

export type HarvestImportIssue = {
  row: number;
  field: string;
  message: string;
};

export type HarvestImportCounts = {
  beds: number;
  plantings: number;
  harvests: number;
};

export type HarvestImportResult = {
  gardenName: string;
  gardenId: string | null;
  incoming: HarvestImportCounts;
  removed: HarvestImportCounts & { observations: number; photos: number };
  errors: HarvestImportIssue[];
  confirmation: string | null;
};

export type HarvestReportAccess = { gardenName: string; canReplace: boolean };

