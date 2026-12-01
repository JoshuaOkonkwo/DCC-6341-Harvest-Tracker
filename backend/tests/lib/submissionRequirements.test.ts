import { describe, expect, it } from "vitest";
import {
  requirementProgress,
  unmetMessage,
  type RequirementRule,
} from "../../src/lib/submissionRequirements.js";

const rule = (overrides: Partial<RequirementRule>): RequirementRule => ({
  id: "r1",
  requirementType: "observation",
  metricName: null,
  expectedUnit: null,
  minimumCount: 1,
  ...overrides,
});

describe("requirementProgress", () => {
  it("counts the included observations", () => {
    const [progress] = requirementProgress(
      [rule({ requirementType: "observation", minimumCount: 2 })],
      [
        { measurements: [], photoCount: 0 },
        { measurements: [], photoCount: 0 },
      ],
      0,
    );

    expect(progress).toMatchObject({ count: 2, met: true });
  });

  it("counts measurements of the metric ignoring case, in the expected unit when one is named", () => {
    const observations = [
      {
        measurements: [
          { metricName: "Height", unit: "cm" },
          { metricName: "leaf_count", unit: "count" },
        ],
        photoCount: 0,
      },
      { measurements: [{ metricName: "height", unit: "IN" }], photoCount: 0 },
    ];

    const [anyUnit, inCm] = requirementProgress(
      [
        rule({ id: "a", requirementType: "measurement", metricName: "height", minimumCount: 2 }),
        rule({
          id: "b",
          requirementType: "measurement",
          metricName: " HEIGHT ",
          expectedUnit: "cm",
          minimumCount: 2,
        }),
      ],
      observations,
      0,
    );

    expect(anyUnit).toMatchObject({ count: 2, met: true });
    expect(inCm).toMatchObject({ count: 1, met: false });
  });

  it("counts observation photos and evidence photos together", () => {
    const [progress] = requirementProgress(
      [rule({ requirementType: "photo", minimumCount: 3 })],
      [{ measurements: [], photoCount: 2 }],
      1,
    );

    expect(progress).toMatchObject({ count: 3, met: true });
  });
});

describe("unmetMessage", () => {
  it("says what is still needed for each unmet requirement", () => {
    const progress = requirementProgress(
      [
        rule({ id: "a", requirementType: "observation", minimumCount: 1 }),
        rule({
          id: "b",
          requirementType: "measurement",
          metricName: "height",
          expectedUnit: "cm",
          minimumCount: 3,
        }),
        rule({ id: "c", requirementType: "photo", minimumCount: 1 }),
      ],
      [{ measurements: [{ metricName: "height", unit: "cm" }], photoCount: 0 }],
      0,
    );

    expect(unmetMessage(progress)).toBe(
      "This work doesn't meet the activity's requirements yet. Still needed: 2 more height measurements in cm, 1 more photo.",
    );
  });

  it("is undefined when every requirement is met", () => {
    const progress = requirementProgress(
      [rule({ requirementType: "observation" })],
      [{ measurements: [], photoCount: 0 }],
      0,
    );

    expect(unmetMessage(progress)).toBeUndefined();
  });
});
