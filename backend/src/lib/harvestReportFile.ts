import { parse, stringify } from "csv/sync";
import ExcelJS from "exceljs";
import type { HarvestReportFormat } from "../../../shared/harvest-reports.js";
import {
  BED_SECTION,
  bedTitles,
  harvestTitles,
  MAX_HARVEST_GROUPS,
  MAX_REPORT_BYTES,
  MAX_REPORT_ROWS,
  parseGardenSpreadsheet,
  PERIOD_HEADING,
  plantingTitles,
  type SheetRow,
} from "./harvestReportRows.js";
import { checkWorkbookSize } from "./harvestReportZip.js";
import { httpError } from "./httpError.js";

export const REPORT_MIME = {
  csv: "text/csv",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
const MAX_COLUMNS = plantingTitles.length + MAX_HARVEST_GROUPS * 3;
const MAX_SHEET_ROWS = MAX_REPORT_ROWS * 2 + 5;
const sizeError = () =>
  httpError(400, "This garden report is too large. Choose a shorter planting date range.");

function csvCell(value: string) {
  // Spreadsheet apps must open user-controlled names and units as text.
  return /^['=+\-@\t\r\n＝＋－＠]/u.test(value) ? "'" + value : value;
}

export async function writeHarvestReport(
  format: HarvestReportFormat,
  name: string,
  period: { from: string; to: string },
  plantings: string[][],
  beds: string[][],
  harvestGroups: number,
) {
  if (
    plantings.length > MAX_REPORT_ROWS ||
    beds.length > MAX_REPORT_ROWS ||
    harvestGroups > MAX_HARVEST_GROUPS
  ) {
    throw sizeError();
  }
  const header = [...plantingTitles];
  for (let group = 1; group <= harvestGroups; group++) header.push(...harvestTitles(group));
  const rows = [
    [name],
    [PERIOD_HEADING, period.from, period.to],
    header,
    ...plantings,
    [BED_SECTION],
    bedTitles,
    ...beds,
  ];
  if (format === "csv") {
    const file = Buffer.from(
      stringify(
        rows.map((row) => row.map(csvCell)),
        { bom: true },
      ),
    );
    if (file.length > MAX_REPORT_BYTES) throw sizeError();
    return file;
  }

  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Harvests", { views: [{ state: "frozen", ySplit: 3 }] });
  worksheet.addRows(rows);
  for (const index of [1, 3, plantings.length + 4, plantings.length + 5]) {
    worksheet.getRow(index).font = { bold: true };
  }
  worksheet.columns.forEach((column, index) => {
    column.width = index === 0 || index === plantingTitles.indexOf("Bed ID") ? 39 : 21;
  });
  const file = Buffer.from(await workbook.xlsx.writeBuffer());
  if (file.length > MAX_REPORT_BYTES) throw sizeError();
  try {
    checkWorkbookSize(file);
  } catch {
    throw sizeError();
  }
  return file;
}

async function readSheet(file: Buffer, format: HarvestReportFormat): Promise<SheetRow[]> {
  if (format === "csv") {
    const contents = new TextDecoder("utf-8", { fatal: true }).decode(file);
    const rows: string[][] = parse(contents, {
      bom: true,
      relax_column_count: true,
      max_record_size: MAX_REPORT_BYTES,
      to: MAX_SHEET_ROWS + 1,
    });
    if (rows.length > MAX_SHEET_ROWS || rows.some((row) => row.length > MAX_COLUMNS)) {
      throw new Error("CSV exceeds report limits");
    }
    return rows.map((values, index) => ({ row: index + 1, values }));
  }

  checkWorkbookSize(file);
  const workbook = new ExcelJS.Workbook();
  // ExcelJS accepts a Node Buffer at runtime.
  await workbook.xlsx.load(file as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  if (workbook.worksheets.length !== 1) throw new Error("Expected one sheet");
  const rows: SheetRow[] = [];
  workbook.worksheets[0].eachRow((row, rowNumber) => {
    if (rows.length >= MAX_SHEET_ROWS || row.cellCount > MAX_COLUMNS) {
      throw new Error("Workbook exceeds report limits");
    }
    const values = Array.from(
      { length: row.cellCount },
      (_, index) => row.getCell(index + 1).value,
    );
    rows.push({ row: rowNumber, values });
  });
  return rows;
}

export async function readHarvestReport(file: Buffer, format: HarvestReportFormat) {
  let rows: SheetRow[];
  try {
    rows = await readSheet(file, format);
  } catch {
    throw httpError(
      400,
      `Could not read this ${format.toUpperCase()} spreadsheet within the report limits.`,
    );
  }
  return parseGardenSpreadsheet(rows, format === "csv");
}
