import { describe, expect, it } from "vitest";
import {
  bucketSize,
  bucketStart,
  calendarDay,
  compatibleUnits,
  statisticsQuery,
  unitChoices,
  mostRecordedUnit,
  unitKey,
} from "../../src/lib/statistics.js";
describe("statistics dates and units", () => {
  it("starts weeks on Sunday, including Sundays themselves", () => {
    expect(bucketStart("2026-11-07", "week")).toBe("2026-11-01");
    expect(bucketStart("2026-11-08", "week")).toBe("2026-11-08");
    expect(bucketStart("2026-11-09", "week")).toBe("2026-11-08");
    expect(bucketSize("2026-01-01", "2026-03-31")).toBe("day");
    expect(bucketSize("2026-01-01", "2026-04-01")).toBe("week");
  });
  it("uses local calendar days across UTC and daylight-saving boundaries", () => {
    expect(calendarDay(new Date("2026-11-01T03:30:00Z"), "America/New_York")).toBe("2026-10-31");
    expect(calendarDay(new Date("2026-11-01T06:30:00Z"), "America/New_York")).toBe("2026-11-01");
  });
  it("converts only standard compatible dimensions and identical custom units", () => {
    expect(compatibleUnits(" MM ", "ft")).toBe(true);
    expect(compatibleUnits("oz", "kg")).toBe(true);
    expect(compatibleUnits("cm", "kg")).toBe(false);
    expect(compatibleUnits("items", "bunches")).toBe(false);
    expect(compatibleUnits("Bunches", "bunches")).toBe(false);
    expect(compatibleUnits("constructor", "cm")).toBe(false);
    expect(unitKey(" KG ")).toBe("kg");
    expect(unitChoices([{ unit: "g", count: 1 }])[0]).toBe("kg");
    expect(unitChoices([{ unit: "cm", count: 1 }])[0]).toBe("cm");
  });
  it.each([
    { from: "2026-02-30", to: "2026-03-01" },
    { from: "2026-01-02", to: "2026-01-01" },
    { from: "2020-01-01", to: "2026-01-01" },
    { from: "2099-01-01", to: "2099-01-02" },
    { from: "2026-01-01", to: "2026-01-02", timeZone: "Bad/Zone" },
  ])("rejects invalid ranges and zones", (query) => {
    expect(statisticsQuery.safeParse(query).success).toBe(false);
  });
});

it("orders unit choices by the preferred recorded spelling rather than a synthesized unit", () => {
  const grams = [
    { unit: " G ", count: 2 },
    { unit: "g", count: 1 },
  ];
  expect(mostRecordedUnit(grams)).toBe("g");
  expect(unitChoices(grams, mostRecordedUnit(grams))[0]).toBe("g");
  const mixed = [
    { unit: "kg", count: 1 },
    { unit: "bunches", count: 3 },
  ];
  expect(unitChoices(mixed, mostRecordedUnit(mixed))[0]).toBe("bunches");
  expect(unitChoices(mixed, mostRecordedUnit(mixed))).toContain("lb");
  expect(
    mostRecordedUnit([
      { unit: "kg", count: 2 },
      { unit: "bunches", count: 2 },
    ]),
  ).toBe("bunches");
  expect(mostRecordedUnit([])).toBeUndefined();
});
