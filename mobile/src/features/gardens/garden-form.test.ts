import { automaticColor, COLOR_KEYS } from "@/constants/card-colors";
import {
  changesFrom,
  bedChangesFrom,
  gardenChangesFrom,
  ownerLabel,
  validateGridSize,
  validateNameAndDescription,
} from "./garden-form";

describe("validateNameAndDescription", () => {
  it("accepts a name, trimmed, and leaves the description out when it is empty", () => {
    expect(
      validateNameAndDescription({ name: "  Back yard  ", description: "   " }, "garden"),
    ).toEqual({ values: { name: "Back yard", description: undefined } });
  });

  it("keeps a description, trimmed", () => {
    expect(
      validateNameAndDescription({ name: "Bed A", description: "  Sunny, by the fence " }, "bed"),
    ).toEqual({ values: { name: "Bed A", description: "Sunny, by the fence" } });
  });

  it("asks for a name, naming what it is for", () => {
    expect(validateNameAndDescription({ name: "   ", description: "" }, "garden")).toEqual({
      errors: { name: "Enter a name for the garden." },
    });
    expect(validateNameAndDescription({ name: "", description: "" }, "bed")).toEqual({
      errors: { name: "Enter a name for the bed." },
    });
  });

  it("accepts a name of exactly 100 characters, but not 101", () => {
    expect(
      validateNameAndDescription({ name: "x".repeat(100), description: "" }, "bed"),
    ).toHaveProperty("values");
    expect(validateNameAndDescription({ name: "x".repeat(101), description: "" }, "bed")).toEqual({
      errors: { name: "Use 100 characters or fewer for the name." },
    });
  });

  it("accepts a description of exactly 500 characters, but not 501", () => {
    expect(
      validateNameAndDescription({ name: "Bed", description: "x".repeat(500) }, "bed"),
    ).toHaveProperty("values");
    expect(
      validateNameAndDescription({ name: "Bed", description: "x".repeat(501) }, "bed"),
    ).toEqual({
      errors: { description: "Use 500 characters or fewer for the description." },
    });
  });

  it("reports every problem at once", () => {
    expect(
      validateNameAndDescription({ name: "", description: "x".repeat(501) }, "garden"),
    ).toEqual({
      errors: {
        name: "Enter a name for the garden.",
        description: "Use 500 characters or fewer for the description.",
      },
    });
  });

  it("measures length after trimming, as the API does", () => {
    expect(
      validateNameAndDescription({ name: ` ${"x".repeat(100)} `, description: "" }, "bed"),
    ).toHaveProperty("values");
  });
});

describe("changesFrom", () => {
  const bed = { name: "Bed A", description: "Sunny" };

  it("is empty when nothing is different", () => {
    expect(changesFrom(bed, { name: "Bed A", description: "Sunny" })).toEqual({});
  });

  it("holds only the name when only the name changed", () => {
    expect(changesFrom(bed, { name: "Raised bed", description: "Sunny" })).toEqual({
      name: "Raised bed",
    });
  });

  it("holds only the description when only the description changed", () => {
    expect(changesFrom(bed, { name: "Bed A", description: "Shady" })).toEqual({
      description: "Shady",
    });
  });

  it("clears the description with null when it was emptied", () => {
    expect(changesFrom(bed, { name: "Bed A", description: undefined })).toEqual({
      description: null,
    });
  });

  it("treats a missing description and an empty one as the same", () => {
    const noDescription = { name: "Bed A", description: null };

    expect(changesFrom(noDescription, { name: "Bed A", description: undefined })).toEqual({});
  });
});

describe("validateGridSize", () => {
  it("accepts a number of rows and columns, trimmed", () => {
    expect(validateGridSize({ rows: " 4 ", columns: "6" })).toEqual({
      values: { gridRows: 4, gridColumns: 6 },
    });
  });

  it("accepts the smallest grid and the largest", () => {
    expect(validateGridSize({ rows: "1", columns: "1" })).toHaveProperty("values");
    expect(validateGridSize({ rows: "13", columns: "13" })).toHaveProperty("values");
  });

  it("asks for a number from 1 to 13 for each, naming which one", () => {
    expect(validateGridSize({ rows: "", columns: "5" })).toEqual({
      errors: { rows: "Enter a number of rows from 1 to 13." },
    });
    expect(validateGridSize({ rows: "5", columns: "  " })).toEqual({
      errors: { columns: "Enter a number of columns from 1 to 13." },
    });
  });

  it.each(["0", "14", "-2", "2.5", "four", "1e1", "5 6", "+3"])(
    "refuses %s, which isn't a whole number from 1 to 13",
    (typed) => {
      expect(validateGridSize({ rows: typed, columns: "5" })).toEqual({
        errors: { rows: "Enter a number of rows from 1 to 13." },
      });
    },
  );

  it("reports both when neither is right", () => {
    expect(validateGridSize({ rows: "0", columns: "99" })).toEqual({
      errors: {
        rows: "Enter a number of rows from 1 to 13.",
        columns: "Enter a number of columns from 1 to 13.",
      },
    });
  });
});

describe("bedChangesFrom", () => {
  const current = {
    name: "Back yard",
    description: "By the shed",
    gridRows: 4,
    gridColumns: 6,
  };
  const same = { name: "Back yard", description: "By the shed", gridRows: 4, gridColumns: 6 };

  it("is empty when nothing differs", () => {
    expect(bedChangesFrom(current, same)).toEqual({});
  });

  it("holds only the fields that differ", () => {
    expect(bedChangesFrom(current, { ...same, name: "Front yard", gridRows: 8 })).toEqual({
      name: "Front yard",
      gridRows: 8,
    });
    expect(bedChangesFrom(current, { ...same, gridColumns: 2 })).toEqual({ gridColumns: 2 });
  });

  it("clears a description that was emptied", () => {
    expect(bedChangesFrom(current, { ...same, description: undefined })).toEqual({
      description: null,
    });
  });
});

describe("gardenChangesFrom and public", () => {
  it("includes isPublic only when it changes", () => {
    const current = { name: "A", description: null, isPublic: false };

    expect(gardenChangesFrom(current, { ...current, description: undefined })).toEqual({});
    expect(
      gardenChangesFrom(current, { ...current, description: undefined, isPublic: true }),
    ).toEqual({ isPublic: true });
  });
});

describe("ownerLabel", () => {
  it("says a garden with an organization is an organization garden, and any other is personal", () => {
    expect(ownerLabel({ organizationId: "org-1" })).toBe("Organization");
    expect(ownerLabel({ organizationId: null })).toBe("Personal");
  });
});

describe("gardenChangesFrom and colour", () => {
  const current = { name: "Back yard", description: null, isPublic: false, shownColor: "teal" };
  const same = { name: "Back yard", description: undefined, isPublic: false };

  it("sends nothing when the colour shown is left as it is, even an automatic one", () => {
    expect(gardenChangesFrom(current, { ...same, color: "teal" })).toEqual({});
  });

  it("sends a colour that was picked", () => {
    expect(gardenChangesFrom(current, { ...same, color: "plum" })).toEqual({ color: "plum" });
  });
});

describe("automaticColor", () => {
  it("is the same for the same id, and one of the card colours", () => {
    const color = automaticColor("b619b6b2-1285-4c55-b4b3-418564e01b88");
    expect(automaticColor("b619b6b2-1285-4c55-b4b3-418564e01b88")).toBe(color);
    expect(COLOR_KEYS).toContain(color);
  });

  it("spreads ids across the colours", () => {
    const ids = Array.from({ length: 40 }, (_, i) => `garden-${i}`);
    expect(new Set(ids.map(automaticColor)).size).toBeGreaterThan(3);
  });
});
