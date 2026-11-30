import {
  canChangeObservation,
  emptyObservation,
  MAX_MEASUREMENTS,
  MAX_NOTES_LENGTH,
  observationChangesFrom,
  observationFieldsFrom,
  validateObservation,
  type MeasurementFields,
  type ObservationFields,
} from "./observation-form";
import type { GrowthObservation } from "./types";

describe("editing an observation", () => {
  // 9:30:45 in the person's time zone: saved with seconds, shown to the minute.
  const observedAt = new Date(2026, 3, 14, 9, 30, 45).toISOString();
  const saved: GrowthObservation = {
    id: "o-1",
    plantingId: "p-1",
    observedAt,
    notes: "Healthy",
    recordedByUserId: "u-1",
    createdAt: observedAt,
    updatedAt: observedAt,
    measurements: [
      { id: "m-a", metricName: "height", value: "18", unit: "cm" },
      { id: "m-b", metricName: "leaf count", value: "11", unit: "count" },
    ],
    photos: [],
  };
  const unchanged = {
    observedAt: new Date(2026, 3, 14, 9, 30).toISOString(),
    notes: "Healthy",
    measurements: [
      { metricName: "leaf count", value: "11", unit: "count" },
      { metricName: "height", value: "18", unit: "cm" },
    ],
  };

  it("fills the form with the observation, its time to the minute", () => {
    expect(observationFieldsFrom(saved)).toEqual({
      observedOn: "2026-04-14",
      observedTime: "09:30",
      notes: "Healthy",
      measurements: [
        { key: "m1", metricName: "height", value: "18", unit: "cm" },
        { key: "m2", metricName: "leaf count", value: "11", unit: "count" },
      ],
    });
  });

  it("sends nothing when nothing changed, ignoring seconds and the order of measurements", () => {
    expect(observationChangesFrom(saved, unchanged)).toEqual({});
  });

  it("sends only what changed, clearing emptied notes", () => {
    const later = new Date(2026, 3, 14, 10, 0).toISOString();

    expect(observationChangesFrom(saved, { ...unchanged, observedAt: later })).toEqual({
      observedAt: later,
    });
    expect(observationChangesFrom(saved, { ...unchanged, notes: undefined })).toEqual({
      notes: null,
    });
  });

  it("sends every measurement when any of them changed", () => {
    const measurements = [{ metricName: "height", value: "19", unit: "cm" }];

    expect(observationChangesFrom(saved, { ...unchanged, measurements })).toEqual({
      measurements,
    });
  });

  it("lets editors change any observation, and others only their own while they can add one", () => {
    const mine = { recordedByUserId: "u-me" };
    const theirs = { recordedByUserId: "u-other" };

    expect(canChangeObservation(theirs, ["view", "edit_planting"], "u-me")).toBe(true);
    expect(canChangeObservation(mine, ["view", "add_observation"], "u-me")).toBe(true);
    expect(canChangeObservation(theirs, ["view", "add_observation"], "u-me")).toBe(false);
    expect(canChangeObservation(mine, ["view"], "u-me")).toBe(false);
  });
});

const NOW = new Date(2026, 3, 20, 12, 0);
const CONTEXT = { plantedAt: "2026-03-15T12:00:00.000Z", photoCount: 0, now: NOW };

function row(overrides: Partial<MeasurementFields> = {}): MeasurementFields {
  return { key: "m1", metricName: "height", value: "18", unit: "cm", ...overrides };
}

function fields(overrides: Partial<ObservationFields> = {}): ObservationFields {
  return {
    observedOn: "2026-04-14",
    observedTime: "09:30",
    notes: "",
    measurements: [row()],
    ...overrides,
  };
}

function errorsOf(input: ObservationFields, context = CONTEXT) {
  const checked = validateObservation(input, context);
  if (!("errors" in checked)) throw new Error("Expected errors");
  return checked.errors;
}

function valuesOf(input: ObservationFields, context = CONTEXT) {
  const checked = validateObservation(input, context);
  if ("errors" in checked) throw new Error(`Unexpected errors: ${JSON.stringify(checked.errors)}`);
  return checked.values;
}

describe("emptyObservation", () => {
  it("starts at the moment the form opens, with nothing else filled in", () => {
    expect(emptyObservation(new Date(2026, 3, 14, 9, 5))).toEqual({
      observedOn: "2026-04-14",
      observedTime: "09:05",
      notes: "",
      measurements: [],
    });
  });
});

describe("validateObservation", () => {
  it("hands on the moment, trimmed notes, and trimmed measurements", () => {
    const values = valuesOf(
      fields({
        notes: "  Healthy growth ",
        measurements: [row({ metricName: " height ", value: " 18.5 ", unit: " cm " })],
      }),
    );

    expect(values).toEqual({
      observedAt: new Date(2026, 3, 14, 9, 30).toISOString(),
      notes: "Healthy growth",
      measurements: [{ metricName: "height", value: "18.5", unit: "cm" }],
    });
  });

  it("leaves out empty notes", () => {
    expect(valuesOf(fields({ notes: "   " })).notes).toBeUndefined();
  });

  it("accepts notes alone, a measurement alone, or a photo alone", () => {
    expect(() => valuesOf(fields({ measurements: [], notes: "Wilting" }))).not.toThrow();
    expect(() => valuesOf(fields())).not.toThrow();
    expect(() =>
      valuesOf(fields({ measurements: [] }), { ...CONTEXT, photoCount: 1 }),
    ).not.toThrow();
  });

  it("refuses an observation with nothing in it", () => {
    expect(errorsOf(fields({ measurements: [] })).form).toBe(
      "Add notes, a measurement, or a photo.",
    );
  });

  it("ignores rows left entirely blank", () => {
    const values = valuesOf(
      fields({ measurements: [row(), row({ key: "m2", metricName: " ", value: "", unit: "" })] }),
    );

    expect(values.measurements).toHaveLength(1);
  });

  it("doesn't count a blank row as something recorded", () => {
    const errors = errorsOf(
      fields({ measurements: [row({ metricName: "", value: "", unit: "" })] }),
    );

    expect(errors.form).toBe("Add notes, a measurement, or a photo.");
  });

  describe("when", () => {
    it.each([
      ["", "Enter the date of the observation."],
      ["2026-02-30", "Enter a real date as YYYY-MM-DD, for example 2026-04-14."],
      ["4/14/2026", "Enter a real date as YYYY-MM-DD, for example 2026-04-14."],
      ["2026-04-21", "Choose a date that isn't in the future."],
      ["2026-03-14", "Choose a date on or after the planting date, Mar 15, 2026."],
    ])("refuses the date %p", (observedOn, message) => {
      expect(errorsOf(fields({ observedOn })).observedOn).toBe(message);
    });

    it("says why no date works when the planting is dated after today", () => {
      const ahead = { ...CONTEXT, plantedAt: "2026-04-21T12:00:00.000Z" };

      for (const observedOn of ["2026-04-20", "2026-04-21"]) {
        expect(errorsOf(fields({ observedOn }), ahead).observedOn).toBe(
          "This planting is dated Apr 21, 2026, which hasn't come yet. Observations can be added from that day, or change the planting's date.",
        );
      }
    });

    it("accepts the planting day itself, even early in the morning", () => {
      expect(() =>
        valuesOf(fields({ observedOn: "2026-03-15", observedTime: "00:00" })),
      ).not.toThrow();
    });

    it.each([
      ["", "Enter the time."],
      ["25:00", "Enter a time as HH:MM, for example 09:30 or 14:05."],
      ["9.30", "Enter a time as HH:MM, for example 09:30 or 14:05."],
    ])("refuses the time %p", (observedTime, message) => {
      expect(errorsOf(fields({ observedTime })).observedTime).toBe(message);
    });

    it("accepts a single-digit hour", () => {
      expect(valuesOf(fields({ observedTime: "9:30" })).observedAt).toBe(
        new Date(2026, 3, 14, 9, 30).toISOString(),
      );
    });

    it("refuses a later time today", () => {
      const errors = errorsOf(fields({ observedOn: "2026-04-20", observedTime: "12:01" }));

      expect(errors.observedTime).toBe("Choose a time that isn't in the future.");
    });

    it("accepts right now", () => {
      expect(() =>
        valuesOf(fields({ observedOn: "2026-04-20", observedTime: "12:00" })),
      ).not.toThrow();
    });
  });

  describe("measurements", () => {
    it.each([
      [{ metricName: "" }, "metricName", "Enter what was measured, such as height."],
      [
        { metricName: "x".repeat(101) },
        "metricName",
        "Use 100 characters or fewer for the measurement.",
      ],
      [{ value: "" }, "value", "Enter the value."],
      [{ value: "-1" }, "value", "Enter a number of 0 or more, for example 18 or 4.5."],
      [{ value: "1e3" }, "value", "Enter a number of 0 or more, for example 18 or 4.5."],
      [{ value: ".5" }, "value", "Enter a number of 0 or more, for example 18 or 4.5."],
      [{ value: "1".repeat(21) }, "value", "Use 20 characters or fewer for the value."],
      [{ unit: "" }, "unit", "Enter the unit, such as cm or count."],
      [{ unit: "u".repeat(51) }, "unit", "Use 50 characters or fewer for the unit."],
      [{ value: "2.5", unit: "count" }, "value", "A count is a whole number, for example 11."],
      [{ value: "2.5", unit: " Count " }, "value", "A count is a whole number, for example 11."],
    ] as const)("refuses %p", (change, field, message) => {
      const errors = errorsOf(fields({ measurements: [row(change)] }));

      expect(errors.measurements?.m1?.[field]).toBe(message);
    });

    it("accepts 0 and a whole count", () => {
      expect(() =>
        valuesOf(
          fields({
            measurements: [
              row({ value: "0" }),
              row({ key: "m2", metricName: "leaves", value: "11", unit: "count" }),
            ],
          }),
        ),
      ).not.toThrow();
    });

    it("refuses the same metric twice, ignoring capitals and spaces, on the later row", () => {
      const errors = errorsOf(
        fields({ measurements: [row(), row({ key: "m2", metricName: " Height " })] }),
      );

      expect(errors.measurements?.m1).toBeUndefined();
      expect(errors.measurements?.m2?.metricName).toBe(
        "This measurement is already in the list. Remove one of them.",
      );
    });

    it(`refuses more than ${MAX_MEASUREMENTS}`, () => {
      const many = Array.from({ length: MAX_MEASUREMENTS + 1 }, (_, i) =>
        row({ key: `m${i}`, metricName: `metric ${i}` }),
      );

      expect(errorsOf(fields({ measurements: many })).form).toBe("Use 20 measurements or fewer.");
    });
  });

  it("refuses notes over the limit", () => {
    expect(errorsOf(fields({ notes: "n".repeat(MAX_NOTES_LENGTH + 1) })).notes).toBe(
      "Use 2000 characters or fewer for the notes.",
    );
  });
});
