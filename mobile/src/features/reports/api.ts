import type {
  HarvestReportAccess,
  HarvestReportFormat,
  HarvestImportResult,
} from "../../../../shared/harvest-reports";
import { apiRequest, apiResponse } from "@/lib/api";

const reports = "/reports/harvests";

export const reportTypes = {
  csv: "text/csv",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export type ReportPeriod = { from: string; to: string };
export type PickedReport = { name: string; format: HarvestReportFormat; bytes: ArrayBuffer };
type ImportTarget = { mode: "new" } | { mode: "replace"; gardenId: string; confirmation?: string };

export function getHarvestReportAccess(gardenId: string) {
  return apiRequest<HarvestReportAccess>(`${reports}/access`, { query: { gardenId } });
}

export function downloadHarvestReport(
  gardenId: string,
  format: HarvestReportFormat,
  period: ReportPeriod,
) {
  return apiResponse(`${reports}/export`, { query: { gardenId, format, ...period } });
}

export function importHarvestReport(
  target: ImportTarget,
  file: PickedReport,
  action: "preview" | "commit",
) {
  return apiRequest<HarvestImportResult>(`${reports}/import/${action}`, {
    method: "POST",
    query: { ...target, format: file.format },
    rawBody: { bytes: file.bytes, contentType: reportTypes[file.format] },
  });
}
