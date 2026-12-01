import { z } from "zod";
import type { HarvestImportIssue } from "../../../shared/harvest-reports.js";
import {
  descriptionField,
  gridSizeField,
  nameField,
  pastDayField,
  positiveAmountField,
  unitField,
} from "./fieldRules.js";

export const REPORT_FORMATS = ["csv", "xlsx"] as const;
export const MAX_REPORT_ROWS = 1000;
export const MAX_REPORT_BYTES = 4 * 1024 * 1024;
export const BED_SECTION = "Beds";
export const PERIOD_HEADING = "Date Planted Range";

export const plantingTitles = [
  "Planting ID",
  "Season/Year",
  "Date Planted",
  "Crop Name",
  "Variety",
  "Crop Type",
  "Started From",
  "Quantity",
  "Quantity Unit",
  "Bed Name",
  "Bed ID",
  "Bed Spot",
  "Status",
  "Date Finished",
];
const MAX_SPREADSHEET_COLUMNS = 16_384;
export const MAX_HARVEST_GROUPS = Math.floor((MAX_SPREADSHEET_COLUMNS - plantingTitles.length) / 3);
export const MAX_EXPORT_HARVESTS = 100_000;
export const bedTitles = ["Bed ID", "Bed Name", "Bed Description", "Bed Rows", "Bed Columns"];
export function harvestTitles(group: number) {
  const prefix = group === 1 ? "Harvest" : `Harvest ${group}`;
  return [prefix, `${prefix} Unit`, `${prefix} Date`];
}

const format = z.enum(REPORT_FORMATS);
export const harvestExportQuery = z
  .strictObject({
    gardenId: z.uuid(),
    format,
    from: z.iso.date(),
    to: z.iso.date(),
  })
  .refine(({ from, to }) => from <= to, {
    path: ["to"],
    message: "End date cannot be before the start date",
  });
export const harvestImportQuery = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("new"), format }),
  z.strictObject({
    mode: z.literal("replace"),
    gardenId: z.uuid(),
    format,
    confirmation: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  }),
]);

export type HarvestExportQuery = z.infer<typeof harvestExportQuery>;
export type HarvestImportQuery = z.infer<typeof harvestImportQuery>;
type SheetCell = unknown;
export type SheetRow = { row: number; values: SheetCell[] };

const optionalId = z
  .string()
  .toLowerCase()
  .pipe(z.union([z.uuid(), z.literal("")]));
const day = z.iso
  .date()
  .transform((value) => `${value}T12:00:00.000Z`)
  .pipe(pastDayField)
  .transform((value) => new Date(value));
const sized = z.string().regex(/^\d+$/).transform(Number).pipe(gridSizeField);
const cropType = z
  .enum(["Fruiting", "Root", "Leafy Greens"])
  .transform(
    (label) =>
      ({ Fruiting: "fruiting", Root: "root", "Leafy Greens": "leafy_green" })[label] as
        "fruiting" | "root" | "leafy_green",
  );
const startedFrom = z
  .enum(["Seed", "Transplant"])
  .transform((label) => (label === "Seed" ? ("seed" as const) : ("transplant" as const)));
const status = z
  .enum(["Planned", "Active", "Completed"])
  .transform((label) => label.toLowerCase() as "planned" | "active" | "completed");
const position = z
  .string()
  .regex(/^[A-M][1-9][0-9]?$/i, "Enter a bed spot such as A1.")
  .transform((value) => ({
    row: value.toUpperCase().charCodeAt(0) - 64,
    column: Number(value.slice(1)),
  }))
  .pipe(z.object({ row: gridSizeField, column: gridSizeField }));

const bedSchema = z.object({
  "Bed ID": optionalId,
  "Bed Name": nameField,
  "Bed Description": descriptionField,
  "Bed Rows": sized,
  "Bed Columns": sized,
});
const plantingSchema = z.object({
  "Planting ID": optionalId,
  "Bed ID": optionalId,
  "Bed Name": nameField,
  "Date Planted": day,
  "Crop Name": nameField,
  Variety: z.string().max(100),
  "Crop Type": cropType,
  "Started From": startedFrom,
  Quantity: positiveAmountField,
  "Quantity Unit": unitField,
  "Bed Spot": position,
  Status: status,
  "Date Finished": z.union([z.literal("").transform(() => null), day]),
});
const harvestSchema = z.tuple([positiveAmountField, unitField, day]);

export function calendarDate(date: Date) {
  return date.toISOString().slice(0, 10);
}
export function calendarSeason(date: Date) {
  const seasons = ["Winter", "Spring", "Summer", "Fall"];
  return `${seasons[Math.floor(((date.getUTCMonth() + 1) % 12) / 3)]} ${date.getUTCFullYear()}`;
}

type Bed = z.infer<typeof bedSchema>;
type Planting = z.infer<typeof plantingSchema>;
type Harvest = z.infer<typeof harvestSchema>;
export type ReportBed = Bed & { row: number; key: string };
export type ReportPlanting = Planting & { row: number; bedKey: string; harvests: Harvest[] };
export type GardenSpreadsheet = {
  name: string;
  beds: ReportBed[];
  plantings: ReportPlanting[];
  errors: HarvestImportIssue[];
};

function isBlank(value: unknown) {
  return value == null || (typeof value === "string" && !value.trim());
}

function textCell(value: unknown, unescapeCsv: boolean): string | undefined {
  if (isBlank(value)) return "";
  if (typeof value === "string") {
    const raw = unescapeCsv && value.startsWith("'") ? value.slice(1) : value;
    return raw.trim();
  }
  if (value instanceof Date && Number.isFinite(value.valueOf())) return calendarDate(value);
  if (typeof value === "number" && Number.isFinite(value)) {
    return value.toLocaleString("en-US", { useGrouping: false, maximumSignificantDigits: 15 });
  }
  return undefined;
}

function table(rows: SheetRow[], titles: string[], errors: HarvestImportIssue[], csv: boolean) {
  return rows.flatMap(({ row, values }) => {
    if (values.every(isBlank)) return [];
    const cells: Record<string, string> = {};
    if (values.slice(titles.length).some((value) => !isBlank(value))) {
      errors.push({ row, field: "Row", message: "Values extend beyond the column titles." });
      return [];
    }
    for (const [index, title] of titles.entries()) {
      const value = textCell(values[index], csv);
      if (value === undefined) {
        errors.push({ row, field: title, message: "Use a plain value in this cell." });
      } else {
        cells[title] = value;
      }
    }
    return [{ row, cells }];
  });
}

export function parseGardenSpreadsheet(sheet: SheetRow[], csv: boolean): GardenSpreadsheet {
  const [garden, period, plantingHeader, ...rest] = sheet;
  const errors: HarvestImportIssue[] = [];
  const info: GardenSpreadsheet = { name: "", beds: [], plantings: [], errors };
  const name = nameField.safeParse(textCell(garden?.values[0], csv));
  if (name.success && garden?.values.slice(1).every(isBlank)) {
    info.name = name.data;
  } else {
    errors.push({
      row: 1,
      field: "Garden Name",
      message: "Enter the garden name in the first cell.",
    });
  }
  const rangeStart = z.iso.date().safeParse(textCell(period?.values[1], false));
  const rangeEnd = z.iso.date().safeParse(textCell(period?.values[2], false));
  if (
    period?.values[0] !== PERIOD_HEADING ||
    !rangeStart.success ||
    !rangeEnd.success ||
    rangeStart.data > rangeEnd.data ||
    period.values.slice(3).some((value) => !isBlank(value))
  ) {
    errors.push({
      row: period?.row ?? 2,
      field: "Date Planted Range",
      message: "Keep the exported date range row with valid dates.",
    });
  }

  const columnNames = (header: SheetRow | undefined) =>
    header?.values.map((value) => (typeof value === "string" ? value.trim() : "")) ?? [];
  const plantingColumns = columnNames(plantingHeader);
  const count = (plantingColumns.length - plantingTitles.length) / 3;
  const expected = [...plantingTitles];
  if (Number.isInteger(count) && count >= 1 && count <= MAX_HARVEST_GROUPS) {
    for (let group = 1; group <= count; group++) expected.push(...harvestTitles(group));
  }
  if (
    plantingColumns.length !== expected.length ||
    expected.some((title, index) => title !== plantingColumns[index]) ||
    expected.length === plantingTitles.length
  ) {
    errors.push({
      row: plantingHeader?.row ?? 3,
      field: "Plantings",
      message: "Keep the exported planting titles and consecutive harvest groups.",
    });
  }

  const boundary = rest.findIndex(
    ({ values }) => values[0] === BED_SECTION && values.slice(1).every(isBlank),
  );
  const bedsHeader = boundary < 0 ? undefined : rest[boundary + 1];
  const bedColumns = columnNames(bedsHeader);
  if (
    bedColumns.length !== bedTitles.length ||
    bedTitles.some((title, index) => title !== bedColumns[index])
  ) {
    errors.push({
      row: bedsHeader?.row ?? plantingHeader?.row ?? 3,
      field: "Beds",
      message: "Keep the Beds section and its column titles.",
    });
  }
  if (errors.length) return info;

  const bedRows = rest.slice(boundary + 2);
  const plantRows = rest.slice(0, boundary);
  if (bedRows.length > MAX_REPORT_ROWS || plantRows.length > MAX_REPORT_ROWS) {
    errors.push({
      row: 1,
      field: "Report",
      message: `Import up to ${MAX_REPORT_ROWS} beds and plantings each.`,
    });
    return info;
  }

  const bedsById = new Map<string, ReportBed>();
  const bedsByName = new Map<string, ReportBed[]>();
  const errorsFor = (row: number, issues: z.ZodIssue[]) => {
    for (const issue of issues)
      errors.push({ row, field: String(issue.path[0]), message: issue.message });
  };
  for (const { row, cells } of table(bedRows, bedTitles, errors, csv)) {
    const parsed = bedSchema.safeParse(cells);
    if (!parsed.success) {
      errorsFor(row, parsed.error.issues);
      continue;
    }
    const id = parsed.data["Bed ID"];
    const name = parsed.data["Bed Name"];
    const byName = bedsByName.get(name) ?? [];
    if (id ? bedsById.has(id) : byName.some((bed) => !bed["Bed ID"])) {
      errors.push({
        row,
        field: id ? "Bed ID" : "Bed Name",
        message: "This bed appears more than once.",
      });
      continue;
    }
    const bed = { ...parsed.data, row, key: id || `name:${name}` };
    if (id) bedsById.set(id, bed);
    bedsByName.set(name, [...byName, bed]);
    info.beds.push(bed);
  }

  const ids = new Set<string>();
  const occupied = new Set<string>();
  for (const { row, cells } of table(plantRows, plantingColumns, errors, csv)) {
    const parsed = plantingSchema.safeParse(cells);
    if (!parsed.success) {
      errorsFor(row, parsed.error.issues);
      continue;
    }
    const plant = parsed.data;
    const id = plant["Planting ID"];
    const bedId = plant["Bed ID"];
    const byName = bedsByName.get(plant["Bed Name"]);
    const bed = bedId ? bedsById.get(bedId) : byName?.length === 1 ? byName[0] : undefined;
    if (id && ids.has(id))
      errors.push({ row, field: "Planting ID", message: "This planting appears more than once." });
    if (id) ids.add(id);
    if (!bed || bed["Bed Name"] !== plant["Bed Name"]) {
      errors.push({ row, field: "Bed ID", message: "Match a bed from the Beds section." });
      continue;
    }

    const spot = plant["Bed Spot"];
    if (plant.Status !== "completed") {
      const key = `${bed.key}/${spot.row}/${spot.column}`;
      if (spot.row > bed["Bed Rows"] || spot.column > bed["Bed Columns"]) {
        errors.push({ row, field: "Bed Spot", message: "This spot is outside the bed grid." });
      } else if (occupied.has(key)) {
        errors.push({
          row,
          field: "Bed Spot",
          message: "This spot already has an unfinished planting.",
        });
      }
      occupied.add(key);
    }
    const finished = plant["Date Finished"];
    if (
      plant.Status === "completed"
        ? !finished || finished < plant["Date Planted"]
        : finished !== null
    ) {
      errors.push({
        row,
        field: "Date Finished",
        message: "Enter a date on or after planting for a completed planting only.",
      });
    }

    const harvests: Harvest[] = [];
    let gap = false;
    for (let group = 1; group <= count; group++) {
      const titles = harvestTitles(group);
      const values = titles.map((title) => cells[title]);
      if (values.every(isBlank)) {
        gap = true;
        continue;
      }
      const parsedHarvest = harvestSchema.safeParse(values);
      if (!parsedHarvest.success) {
        for (const issue of parsedHarvest.error.issues) {
          errors.push({
            row,
            field: titles[Number(issue.path[0])] ?? titles[0],
            message: issue.message,
          });
        }
        continue;
      }
      const [, , date] = parsedHarvest.data;
      if (gap || (group > 1 && plant["Crop Type"] !== "fruiting")) {
        errors.push({
          row,
          field: titles[0],
          message: "Fill harvest groups in order. Only fruiting crops have additional groups.",
        });
      }
      if (date < plant["Date Planted"] || (harvests.length && date < harvests.at(-1)![2])) {
        errors.push({
          row,
          field: titles[2],
          message: "Use harvest dates in order, on or after planting.",
        });
      }
      harvests.push(parsedHarvest.data);
    }
    info.plantings.push({ ...plant, row, bedKey: bed.key, harvests });
  }
  return info;
}
