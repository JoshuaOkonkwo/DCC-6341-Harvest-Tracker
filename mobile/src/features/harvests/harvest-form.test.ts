import {
  canChangeHarvest,
  emptyHarvest,
  harvestChangesFrom,
  harvestFieldsFrom,
  validateHarvest,
  type HarvestFields,
} from "./harvest-form";
import type { Harvest } from "./types";

const NOW = new Date(2026, 5, 20, 15, 0);
const PLANTED = { plantedAt: "2026-03-15T12:00:00.000Z" };

function fields(overrides: Partial<HarvestFields> = {}): HarvestFields {
  return {
    harvestedOn: "2026-06-10",
    yieldQuantity: "3",
    yieldUnit: "lb",
    destination: "",
    notes: "",
    ...overrides,
  };
}

function errorsOf(input: HarvestFields) {
  const result = validateHarvest(input, PLANTED, NOW);
  return "errors" in result ? result.errors : {};
}

describe("emptyHarvest", () => {
  it("starts on today, with nothing else filled in", () => {
    expect(emptyHarvest(NOW)).toEqual({
      harvestedOn: "2026-06-20",
      yieldQuantity: "",
      yieldUnit: "",
      destination: "",
      notes: "",
    });
  });
});

describe("validateHarvest", () => {
  it("trims what was typed, sends the day at noon UTC, and leaves out empty optional fields", () => {
    const result = validateHarvest(
      fields({ yieldQuantity: " 2.5 ", yieldUnit: " bunches ", destination: "  ", notes: " " }),
      PLANTED,
      NOW,
    );

    expect(result).toEqual({
      values: {
        harvestedAt: "2026-06-10T12:00:00.000Z",
        yieldQuantity: "2.5",
        yieldUnit: "bunches",
        destination: undefined,
        notes: undefined,
      },
    });
  });

  it("keeps a destination and notes", () => {
    const result = validateHarvest(
      fields({ destination: " Donated ", notes: " First pick " }),
      PLANTED,
      NOW,
    );

    expect(result).toMatchObject({ values: { destination: "Donated", notes: "First pick" } });
  });

  it("accepts a harvest on the planting day and on today", () => {
    expect(errorsOf(fields({ harvestedOn: "2026-03-15" }))).toEqual({});
    expect(errorsOf(fields({ harvestedOn: "2026-06-20" }))).toEqual({});
  });

  it.each([
    ["", "Enter the date it was harvested."],
    ["June 10", "Enter a real date as YYYY-MM-DD, for example 2026-06-10."],
    ["2026-02-30", "Enter a real date as YYYY-MM-DD, for example 2026-06-10."],
    ["2026-06-21", "Choose a date that isn't in the future."],
    ["2026-03-14", "Choose a date on or after the planting date, Mar 15, 2026."],
  ])("refuses the date %j", (harvestedOn, message) => {
    expect(errorsOf(fields({ harvestedOn })).harvestedOn).toBe(message);
  });

  it.each([
    ["", "Enter how much was harvested."],
    ["0", "Enter a number greater than 0, for example 3 or 2.5."],
    ["-1", "Enter a number greater than 0, for example 3 or 2.5."],
    ["lots", "Enter a number greater than 0, for example 3 or 2.5."],
    ["1".repeat(21), "Use 20 characters or fewer for the amount."],
    ["1000000.5", "Enter an amount of 1,000,000 or less."],
  ])("refuses the amount %j", (yieldQuantity, message) => {
    expect(errorsOf(fields({ yieldQuantity })).yieldQuantity).toBe(message);
  });

  it.each([
    ["", "Choose a unit, such as lb or bunches."],
    ["u".repeat(51), "Use 50 characters or fewer for the unit."],
  ])("refuses the unit %j", (yieldUnit, message) => {
    expect(errorsOf(fields({ yieldUnit })).yieldUnit).toBe(message);
  });

  it("refuses a destination or notes that are too long", () => {
    const errors = errorsOf(fields({ destination: "d".repeat(101), notes: "n".repeat(2001) }));

    expect(errors.destination).toBe("Use 100 characters or fewer for where it went.");
    expect(errors.notes).toBe("Use 2000 characters or fewer for the notes.");
  });

  it("accepts the longest values allowed", () => {
    expect(
      errorsOf(
        fields({
          yieldQuantity: `1.${"1".repeat(18)}`,
          yieldUnit: "u".repeat(50),
          destination: "d".repeat(100),
          notes: "n".repeat(2000),
        }),
      ),
    ).toEqual({});
  });
});

const SAVED: Harvest = {
  id: "h-1",
  plantingId: "p-1",
  harvestedAt: "2026-06-10T12:00:00.000Z",
  yieldQuantity: "3",
  yieldUnit: "lb",
  destination: "Cafeteria",
  notes: null,
  recordedByUserId: "u-1",
  createdAt: "2026-06-10T15:00:00.000Z",
  updatedAt: "2026-06-10T15:00:00.000Z",
  photos: [],
};

function changesFrom(input: Partial<HarvestFields>) {
  const result = validateHarvest({ ...harvestFieldsFrom(SAVED), ...input }, PLANTED, NOW);
  if (!("values" in result)) throw new Error("expected valid fields");
  return harvestChangesFrom(SAVED, result.values);
}

describe("harvestFieldsFrom", () => {
  it("fills the form with the harvest as it is, empty where nothing was given", () => {
    expect(harvestFieldsFrom(SAVED)).toEqual({
      harvestedOn: "2026-06-10",
      yieldQuantity: "3",
      yieldUnit: "lb",
      destination: "Cafeteria",
      notes: "",
    });
  });
});

describe("harvestChangesFrom", () => {
  it("finds nothing to send when nothing changed", () => {
    expect(changesFrom({})).toEqual({});
  });

  it("treats the same amount written differently as unchanged", () => {
    expect(changesFrom({ yieldQuantity: "3.0" })).toEqual({});
  });

  it("sends only what changed", () => {
    expect(
      changesFrom({ harvestedOn: "2026-06-11", yieldQuantity: "4", yieldUnit: "kg", notes: "Hi" }),
    ).toEqual({
      harvestedAt: "2026-06-11T12:00:00.000Z",
      yieldQuantity: "4",
      yieldUnit: "kg",
      notes: "Hi",
    });
  });

  it("clears an emptied destination with null", () => {
    expect(changesFrom({ destination: "  " })).toEqual({ destination: null });
  });
});

describe("canChangeHarvest", () => {
  it("lets anyone with edit_planting change any harvest", () => {
    expect(canChangeHarvest(SAVED, ["view", "edit_planting"], "u-other")).toBe(true);
  });

  it("lets whoever recorded it change it while they can record harvests", () => {
    expect(canChangeHarvest(SAVED, ["view", "add_harvest"], "u-1")).toBe(true);
    expect(canChangeHarvest(SAVED, ["view"], "u-1")).toBe(false);
  });

  it("doesn't let others without edit_planting change it", () => {
    expect(canChangeHarvest(SAVED, ["view", "add_harvest"], "u-other")).toBe(false);
    expect(canChangeHarvest(SAVED, ["view", "add_harvest"], undefined)).toBe(false);
  });
});
