import { recountRequirements } from "./requirement-progress";
import type { Submission } from "./types";

type Progress = Submission["requirements"][number];

function requirement(overrides: Partial<Progress>): Progress {
  return {
    requirementId: "r-1",
    requirementType: "observation",
    metricName: null,
    expectedUnit: null,
    minimumCount: 2,
    count: 0,
    met: false,
    ...overrides,
  };
}

function observation(measurements: [string, string][], photos = 0) {
  return {
    measurements: measurements.map(([metricName, unit], index) => ({
      id: `m-${index}`,
      metricName,
      value: "1",
      unit,
    })),
    photos: Array.from({ length: photos }, (_, index) => ({
      id: `p-${index}`,
      caption: null,
      createdAt: "2026-11-30T09:30:00.000Z",
      mediaType: "image/jpeg",
      uploadedByUserId: "u-stu",
      url: null,
    })),
  };
}

describe("recountRequirements", () => {
  it("counts observations, matching measurements, and photos with evidence", () => {
    const observations = [
      observation([["Height", " CM "]], 1),
      observation([
        ["height", "in"],
        ["width", "cm"],
      ]),
    ];

    const counted = recountRequirements(
      [
        requirement({ requirementId: "obs" }),
        requirement({
          requirementId: "cm",
          requirementType: "measurement",
          metricName: "height",
          expectedUnit: "cm",
        }),
        requirement({ requirementId: "any", requirementType: "measurement", metricName: "height" }),
        requirement({ requirementId: "photo", requirementType: "photo", minimumCount: 3 }),
      ],
      observations,
      1,
    );

    expect(counted.map(({ requirementId, count, met }) => [requirementId, count, met])).toEqual([
      ["obs", 2, true],
      ["cm", 1, false],
      ["any", 2, true],
      ["photo", 2, false],
    ]);
  });
});
