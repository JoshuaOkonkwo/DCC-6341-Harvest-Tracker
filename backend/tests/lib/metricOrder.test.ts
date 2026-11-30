import { describe, expect, it } from "vitest";

import { compareMetricNames } from "../../src/lib/metricOrder.js";

describe("compareMetricNames", () => {
  it("puts the common measurements first, in the observation form's order, then the rest by name", () => {
    const names = ["fruit count", "zinnia buds", "height", "leaf count", "aphids", "stem width"];
    expect(names.sort(compareMetricNames)).toEqual([
      "height",
      "stem width",
      "leaf count",
      "fruit count",
      "aphids",
      "zinnia buds",
    ]);
  });

  it("knows a common measurement whatever its case or spacing", () => {
    expect(compareMetricNames(" Width ", "height")).toBeGreaterThan(0);
    expect(compareMetricNames("Width", "aphids")).toBeLessThan(0);
  });
});
