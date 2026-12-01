import {
  activityChangesFrom,
  dueLabel,
  emptyActivity,
  emptyRequirement,
  fieldsFromActivity,
  linkLabel,
  linkValueOf,
  requirementLabel,
  statusNote,
  validateActivity,
  type ActivityFields,
} from "./activity-form";
import type { Activity } from "./types";

const NOW = new Date(2026, 10, 28, 9, 0);

function fields(overrides: Partial<ActivityFields> = {}): ActivityFields {
  return {
    title: " Measure the tomatoes ",
    instructions: " Measure each plant. ",
    dueOn: "2026-12-04",
    dueTime: "15:00",
    link: {},
    requirements: [
      { ...emptyRequirement("r1", "measurement"), metricName: " height ", expectedUnit: " cm " },
    ],
    ...overrides,
  };
}

function activity(overrides: Partial<Activity> = {}): Activity {
  return {
    id: "a-1",
    classroomId: "c-1",
    title: "Measure the tomatoes",
    instructions: "Measure each plant.",
    dueAt: new Date(2026, 11, 4, 15, 0).toISOString(),
    status: "draft",
    publishedAt: null,
    createdByUserId: "u-1",
    createdAt: "2026-11-28T00:00:00.000Z",
    updatedAt: "2026-11-28T00:00:00.000Z",
    link: null,
    requirements: [
      {
        id: "q-1",
        requirementType: "measurement",
        metricName: "height",
        expectedUnit: "cm",
        minimumCount: 1,
        instructions: null,
      },
    ],
    actions: ["edit", "publish", "delete"],
    ...overrides,
  };
}

describe("emptyActivity", () => {
  it("is due a week from today at the end of the day, with nothing linked or required", () => {
    expect(emptyActivity(NOW)).toEqual({
      title: "",
      instructions: "",
      dueOn: "2026-12-05",
      dueTime: "23:59",
      link: {},
      requirements: [],
    });
  });
});

describe("validateActivity", () => {
  it("trims everything and sends the due date as an instant", () => {
    const checked = validateActivity(fields(), { intent: "publish", now: NOW });

    expect(checked).toEqual({
      values: {
        title: "Measure the tomatoes",
        instructions: "Measure each plant.",
        dueAt: new Date(2026, 11, 4, 15, 0).toISOString(),
        link: null,
        requirements: [
          {
            requirementType: "measurement",
            metricName: "height",
            expectedUnit: "cm",
            minimumCount: 1,
          },
        ],
      },
    });
  });

  it("leaves out a measurement's fields on other requirements", () => {
    const row = { ...emptyRequirement("r1", "photo"), minimumCount: "2", metricName: "ignored" };

    const checked = validateActivity(fields({ requirements: [row] }), { intent: "save", now: NOW });

    expect("values" in checked && checked.values.requirements).toEqual([
      { requirementType: "photo", minimumCount: 2 },
    ]);
  });

  it("asks for a title, instructions, and a real due date", () => {
    const checked = validateActivity(
      fields({ title: " ", instructions: "", dueOn: "2026-02-30", dueTime: "25:00" }),
      { intent: "save", now: NOW },
    );

    expect(checked).toEqual({
      errors: {
        title: "Enter a title for the activity.",
        instructions: "Say what students should do.",
        dueOn: "Enter a real date as YYYY-MM-DD, for example 2026-12-04.",
        dueTime: "Enter a time as HH:MM, for example 09:30 or 15:00.",
      },
    });
  });

  it("refuses a due date that has passed, unless it's the one the activity already had", () => {
    const past = fields({ dueOn: "2026-11-27", dueTime: "08:00" });

    expect(validateActivity(past, { intent: "save", now: NOW })).toEqual({
      errors: { dueOn: "Choose a due date and time that haven't passed." },
    });
    expect(
      "values" in
        validateActivity(past, {
          intent: "save",
          now: NOW,
          dueAtBefore: new Date(2026, 10, 27, 8, 0).toISOString(),
        }),
    ).toBe(true);
  });

  it("only needs a requirement to publish", () => {
    const none = fields({ requirements: [] });

    expect(validateActivity(none, { intent: "save", now: NOW })).toHaveProperty("values");
    expect(validateActivity(none, { intent: "publish", now: NOW })).toEqual({
      errors: { requirementList: "Add at least one requirement before publishing." },
    });
  });

  it("checks each requirement", () => {
    const checked = validateActivity(
      fields({
        requirements: [
          { ...emptyRequirement("a", "measurement"), minimumCount: "0" },
          { ...emptyRequirement("b", "photo"), minimumCount: "51" },
          { ...emptyRequirement("c", "observation"), minimumCount: "1.5" },
        ],
      }),
      { intent: "save", now: NOW },
    );

    expect(checked).toEqual({
      errors: {
        requirements: {
          a: {
            minimumCount: "Enter a whole number of at least 1.",
            metricName: "Enter what to measure, such as height.",
          },
          b: { minimumCount: "Ask for 50 or fewer." },
          c: { minimumCount: "Enter a whole number of at least 1." },
        },
      },
    });
  });

  it("refuses the same requirement twice", () => {
    const measured = validateActivity(
      fields({
        requirements: [
          { ...emptyRequirement("a", "measurement"), metricName: "Height" },
          { ...emptyRequirement("b", "measurement"), metricName: " height" },
        ],
      }),
      { intent: "save", now: NOW },
    );
    const photos = validateActivity(
      fields({ requirements: [emptyRequirement("a", "photo"), emptyRequirement("b", "photo")] }),
      { intent: "save", now: NOW },
    );

    expect(measured).toEqual({
      errors: {
        requirements: {
          b: { metricName: "This measurement is already required. Remove one of them." },
        },
      },
    });
    expect(photos).toEqual({
      errors: { requirementList: "There's already a photo requirement. Remove one of them." },
    });
  });

  it("allows at most 10 requirements", () => {
    const requirements = Array.from({ length: 11 }, (_, i) => ({
      ...emptyRequirement(`r${i}`, "measurement"),
      metricName: `metric ${i}`,
    }));

    expect(validateActivity(fields({ requirements }), { intent: "save", now: NOW })).toEqual({
      errors: { requirementList: "Use 10 requirements or fewer." },
    });
  });
});

describe("linkValueOf", () => {
  it("sends the narrowest choice", () => {
    expect(linkValueOf({})).toBeNull();
    expect(linkValueOf({ gardenId: "g" })).toEqual({ kind: "garden", id: "g" });
    expect(linkValueOf({ gardenId: "g", gardenBedId: "b" })).toEqual({ kind: "bed", id: "b" });
    expect(linkValueOf({ gardenId: "g", gardenBedId: "b", plantingId: "p" })).toEqual({
      kind: "planting",
      id: "p",
    });
  });
});

describe("activityChangesFrom", () => {
  it("is empty when nothing changed", () => {
    const current = activity();
    const checked = validateActivity(fieldsFromActivity(current), {
      intent: "save",
      now: NOW,
      dueAtBefore: current.dueAt,
    });
    if (!("values" in checked)) throw new Error("Expected valid fields");

    expect(activityChangesFrom(current, checked.values)).toEqual({});
  });

  it("sends only what differs, and null to clear the link", () => {
    const current = activity({
      link: {
        kind: "bed",
        gardenId: "g",
        gardenName: "School garden",
        gardenBedId: "b",
        bedName: "Bed A",
        plantingId: null,
        cropName: null,
        variety: null,
        canView: true,
      },
    });

    const changes = activityChangesFrom(current, {
      title: "Photograph the tomatoes",
      instructions: current.instructions,
      dueAt: current.dueAt,
      link: null,
      requirements: [{ requirementType: "photo", minimumCount: 2 }],
    });

    expect(changes).toEqual({
      title: "Photograph the tomatoes",
      link: null,
      requirements: [{ requirementType: "photo", minimumCount: 2 }],
    });
  });

  it("fills the form back in from an activity", () => {
    expect(fieldsFromActivity(activity())).toMatchObject({
      dueOn: "2026-12-04",
      dueTime: "15:00",
      link: {},
      requirements: [{ requirementType: "measurement", metricName: "height", minimumCount: "1" }],
    });
  });
});

describe("labels", () => {
  it("describes each requirement", () => {
    const base = { metricName: null, expectedUnit: null };
    expect(requirementLabel({ ...base, requirementType: "observation", minimumCount: 1 })).toBe(
      "1 observation",
    );
    expect(requirementLabel({ ...base, requirementType: "photo", minimumCount: 3 })).toBe(
      "3 photos",
    );
    expect(
      requirementLabel({
        requirementType: "measurement",
        metricName: "height",
        expectedUnit: "cm",
        minimumCount: 2,
      }),
    ).toBe("2 measurements of height in cm");
  });

  it("names a planting with its bed and garden", () => {
    expect(
      linkLabel({
        kind: "planting",
        gardenId: "g",
        gardenName: "School garden",
        gardenBedId: "b",
        bedName: "Bed A",
        plantingId: "p",
        cropName: "Tomato",
        variety: "Roma",
        canView: true,
      }),
    ).toBe("Tomato (Roma), Bed A, School garden");
  });

  it("says when it's due", () => {
    expect(dueLabel(new Date(2026, 11, 4, 15, 0).toISOString())).toMatch(/^Due Fri, Dec 4, 2026/);
  });
});

describe("statusNote", () => {
  it("says where an activity stands in words", () => {
    expect(statusNote("draft", false)).toBe("Draft. Students can't see it yet.");
    expect(statusNote("published", false)).toBe("Open for submissions.");
    expect(statusNote("published", true)).toBe("Late work is still accepted.");
    expect(statusNote("closed", true)).toBe("Closed. Submissions are no longer accepted.");
    expect(statusNote("archived", false)).toBe("Archived. Students can't see it.");
  });
});
