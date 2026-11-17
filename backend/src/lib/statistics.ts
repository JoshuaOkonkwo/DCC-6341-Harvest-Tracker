import { z } from "zod";

export const standardUnits: Record<string, { kind: string; factor: string }> = {
  mm: { kind: "length", factor: "0.001" },
  cm: { kind: "length", factor: "0.01" },
  m: { kind: "length", factor: "1" },
  in: { kind: "length", factor: "0.0254" },
  ft: { kind: "length", factor: "0.3048" },
  g: { kind: "weight", factor: "1" },
  kg: { kind: "weight", factor: "1000" },
  oz: { kind: "weight", factor: "28.349523125" },
  lb: { kind: "weight", factor: "453.59237" },
};
export function unitSpec(unit: string) {
  return Object.hasOwn(standardUnits, unit) ? standardUnits[unit] : undefined;
}
export function unitKey(unit: string) {
  const trimmed = unit.trim();
  return unitSpec(trimmed.toLowerCase()) ? trimmed.toLowerCase() : trimmed;
}
export function compatibleUnits(a: string, b: string) {
  const firstSpec = unitSpec(unitKey(a));
  const secondSpec = unitSpec(unitKey(b));
  return firstSpec && secondSpec ? firstSpec.kind === secondSpec.kind : unitKey(a) === unitKey(b);
}
export function mostRecordedUnit(recorded: { unit: string; count: number }[]) {
  const counts = new Map<string, number>();
  for (const record of recorded) {
    const unit = unitKey(record.unit);
    counts.set(unit, (counts.get(unit) ?? 0) + Number(record.count));
  }
  return [...counts.keys()].sort(
    (left, right) => counts.get(right)! - counts.get(left)! || left.localeCompare(right),
  )[0];
}

export function unitChoices(recorded: { unit: string; count: number }[], preferredUnit?: string) {
  const totals = new Map<string, number>();
  for (const row of recorded) {
    const key = unitKey(row.unit);
    totals.set(key, (totals.get(key) ?? 0) + Number(row.count));
  }
  const units = [...totals.keys()];
  for (const kind of ["length", "weight"]) {
    if (units.some((unit) => unitSpec(unit)?.kind === kind)) {
      for (const [unit, spec] of Object.entries(standardUnits)) {
        if (spec.kind === kind && !units.includes(unit)) {
          units.push(unit);
        }
      }
    }
  }
  let favorite = preferredUnit;
  if (!favorite) {
    if (units.includes("kg")) {
      favorite = "kg";
    } else if (units.includes("cm")) {
      favorite = "cm";
    } else {
      favorite = mostRecordedUnit(recorded);
    }
  }
  return units.sort((a, b) => (a === favorite ? -1 : b === favorite ? 1 : a.localeCompare(b)));
}
export function calendarDay(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function dayAfter(day: string, offset: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
const zone = z.string().refine((value) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, "Invalid time zone");
export const selectionSchema = z.object({
  gardenId: z.uuid().optional(),
  crop: z.string().trim().min(1).max(100).optional(),
  plantingIds: z
    .string()
    .transform((v) => v.split(","))
    .pipe(
      z
        .array(z.uuid())
        .min(1)
        .max(3)
        .refine((v) => new Set(v).size === v.length, "Duplicate planting ids"),
    )
    .optional(),
});
export const statisticsQuery = selectionSchema
  .extend({
    from: z.iso.date(),
    to: z.iso.date(),
    timeZone: zone.default("UTC"),
    metric: z.string().trim().min(1).max(100).optional(),
    unit: z.string().trim().min(1).max(50).optional(),
  })
  .superRefine((v, ctx) => {
    const days = (Date.parse(v.to) - Date.parse(v.from)) / 86400000 + 1;
    if (days < 1 || days > 366) {
      ctx.addIssue({ code: "custom", path: ["to"], message: "Choose a range from 1 to 366 days" });
    }
    if (zone.safeParse(v.timeZone).success && v.to > calendarDay(new Date(), v.timeZone)) {
      ctx.addIssue({ code: "custom", path: ["to"], message: "End date cannot be in the future" });
    }
  });
export type StatisticsQuery = z.infer<typeof statisticsQuery>;
export type StatisticsSelection = z.infer<typeof selectionSchema>;
export function bucketSize(from: string, to: string): "day" | "week" {
  return (Date.parse(to) - Date.parse(from)) / 86400000 + 1 > 90 ? "week" : "day";
}
export function bucketStart(date: string, size: "day" | "week") {
  return size === "day" ? date : dayAfter(date, -new Date(`${date}T12:00:00Z`).getUTCDay());
}
