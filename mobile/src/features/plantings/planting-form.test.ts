import {
  plantedAtFrom,
  plantedOnFrom,
  plantingChangesFrom,
  validatePlanting,
  type PlantingFields,
} from "./planting-form";

const VALID: PlantingFields = {
  cropName: "Tomato",
  variety: "Roma",
  cropCategory: "fruiting" as const,
  plantingMethod: "seed" as const,
  plantedOn: "2026-03-15",
  initialQuantity: "2.5",
  initialQuantityUnit: "kg",
  notes: "South end",
};

function errorsFor(overrides: Partial<PlantingFields>) {
  const checked = validatePlanting({ ...VALID, ...overrides });
  return "errors" in checked ? checked.errors : {};
}

describe("validatePlanting", () => {
  it("hands on trimmed values, with the day as a time", () => {
    expect(validatePlanting({ ...VALID, cropName: "  Tomato ", notes: " South end " })).toEqual({
      values: {
        cropName: "Tomato",
        variety: "Roma",
        cropCategory: "fruiting" as const,
        plantingMethod: "seed" as const,
        plantedAt: "2026-03-15T12:00:00.000Z",
        initialQuantity: "2.5",
        initialQuantityUnit: "kg",
        notes: "South end",
      },
    });
  });

  it("leaves out empty optional fields", () => {
    const checked = validatePlanting({ ...VALID, variety: "  ", notes: "" });

    expect(checked).toMatchObject({ values: { variety: undefined, notes: undefined } });
  });

  it.each([
    ["crop", { cropName: " " }, "cropName", "Enter the crop."],
    ["date", { plantedOn: "" }, "plantedOn", "Enter the date it was planted."],
    ["quantity", { initialQuantity: "" }, "initialQuantity", "Enter how much was planted."],
    [
      "unit",
      { initialQuantityUnit: "" },
      "initialQuantityUnit",
      "Choose a unit, such as seeds or plants.",
    ],
  ])("requires the %s", (_name, overrides, field, message) => {
    expect(errorsFor(overrides)).toEqual({ [field]: message });
  });

  it.each(["03/15/2026", "2026-3-15", "2026-02-30", "2026-13-01", "soon"])(
    "refuses %s as a date",
    (plantedOn) => {
      expect(errorsFor({ plantedOn }).plantedOn).toContain("YYYY-MM-DD");
    },
  );

  describe("a date after today", () => {
    const now = new Date(2026, 10, 11, 21, 45);

    it("is refused, since a planting records what was planted", () => {
      const checked = validatePlanting({ ...VALID, plantedOn: "2026-11-12" }, now);

      expect("errors" in checked && checked.errors.plantedOn).toBe(
        "Choose a date that isn't in the future.",
      );
    });

    it("leaves today allowed, however late it is", () => {
      expect(validatePlanting({ ...VALID, plantedOn: "2026-11-11" }, now)).toHaveProperty("values");
    });
  });

  it.each(["0", "0.0", "-1", "abc", "1.", ".5", "1,5", "1e3"])(
    "refuses %s as a quantity",
    (initialQuantity) => {
      expect(errorsFor({ initialQuantity }).initialQuantity).toContain("greater than 0");
    },
  );

  it.each(["6", "2.5", "0.25", "100"])("accepts %s as a quantity", (initialQuantity) => {
    expect(errorsFor({ initialQuantity })).toEqual({});
  });

  it("refuses a quantity over 1,000,000", () => {
    expect(errorsFor({ initialQuantity: "1000001" }).initialQuantity).toBe(
      "Enter a quantity of 1,000,000 or less.",
    );
    expect(errorsFor({ initialQuantity: "1000000" })).toEqual({});
  });

  it.each([
    ["crop", { cropName: "x".repeat(101) }, "cropName"],
    ["variety", { variety: "x".repeat(101) }, "variety"],
    ["quantity", { initialQuantity: "1".repeat(21) }, "initialQuantity"],
    ["unit", { initialQuantityUnit: "x".repeat(51) }, "initialQuantityUnit"],
    ["notes", { notes: "x".repeat(2001) }, "notes"],
  ])("limits the length of the %s", (_name, overrides, field) => {
    expect(errorsFor(overrides)).toHaveProperty(field);
  });

  it("needs a crop type and how it was started", () => {
    expect(errorsFor({ cropCategory: undefined, plantingMethod: undefined })).toEqual({
      cropCategory: "Choose the crop type.",
      plantingMethod: "Choose whether it started as a seed or a transplant.",
    });
  });

  it("reports every problem at once", () => {
    expect(Object.keys(errorsFor({ cropName: "", plantedOn: "", initialQuantity: "" }))).toEqual([
      "cropName",
      "plantedOn",
      "initialQuantity",
    ]);
  });
});

describe("plantedOnFrom", () => {
  it("turns a saved time back into the day", () => {
    expect(plantedOnFrom(plantedAtFrom("2026-03-15"))).toBe("2026-03-15");
  });
});

describe("plantingChangesFrom", () => {
  const current = {
    cropName: "Tomato",
    variety: "Roma",
    cropCategory: "fruiting" as const,
    plantingMethod: "seed" as const,
    plantedAt: "2026-03-15T12:00:00.000Z",
    initialQuantity: "2.5",
    initialQuantityUnit: "kg",
    notes: "South end",
  };
  const same = {
    cropName: "Tomato",
    variety: "Roma",
    cropCategory: "fruiting" as const,
    plantingMethod: "seed" as const,
    plantedAt: plantedAtFrom("2026-03-15"),
    initialQuantity: "2.5",
    initialQuantityUnit: "kg",
    notes: "South end",
  };

  it("is empty when nothing changed", () => {
    expect(plantingChangesFrom(current, same)).toEqual({});
  });

  it("treats the same quantity written differently as unchanged", () => {
    expect(plantingChangesFrom(current, { ...same, initialQuantity: "2.50" })).toEqual({});
  });

  it("sends only what changed", () => {
    expect(
      plantingChangesFrom(current, {
        ...same,
        cropName: "Pepper",
        plantedAt: plantedAtFrom("2026-04-01"),
      }),
    ).toEqual({ cropName: "Pepper", plantedAt: "2026-04-01T12:00:00.000Z" });
  });

  it("sends a new crop type or way it was started", () => {
    expect(
      plantingChangesFrom(current, {
        ...same,
        cropCategory: "leafy_green",
        plantingMethod: "transplant",
      }),
    ).toEqual({ cropCategory: "leafy_green", plantingMethod: "transplant" });
  });

  it("clears an emptied optional field with null", () => {
    expect(plantingChangesFrom(current, { ...same, variety: undefined, notes: undefined })).toEqual(
      { variety: null, notes: null },
    );
  });
});
