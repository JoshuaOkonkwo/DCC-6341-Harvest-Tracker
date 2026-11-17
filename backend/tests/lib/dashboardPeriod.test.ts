import { expect, it } from "vitest";
import { dashboardPeriod } from "../../src/lib/dashboardPeriod.js";

it("uses Sunday through today, including Sunday itself", () => {
  expect(dashboardPeriod("UTC", new Date("2026-01-07T12:00:00Z"))).toEqual({
    today: "2026-01-07",
    weekStart: "2026-01-04",
  });
  expect(dashboardPeriod("UTC", new Date("2026-01-04T00:00:00Z"))).toEqual({
    today: "2026-01-04",
    weekStart: "2026-01-04",
  });
});
it("uses the requested local day on both sides of UTC and crosses year boundaries", () => {
  const now = new Date("2026-01-04T03:00:00Z");
  expect(dashboardPeriod("America/New_York", now)).toEqual({
    today: "2026-01-03",
    weekStart: "2025-12-28",
  });
  expect(dashboardPeriod("Pacific/Kiritimati", now)).toEqual({
    today: "2026-01-04",
    weekStart: "2026-01-04",
  });
});
it("handles both daylight-saving transitions as calendar days", () => {
  expect(dashboardPeriod("America/New_York", new Date("2026-03-08T07:00:00Z"))).toEqual({
    today: "2026-03-08",
    weekStart: "2026-03-08",
  });
  expect(dashboardPeriod("America/New_York", new Date("2026-11-01T06:30:00Z"))).toEqual({
    today: "2026-11-01",
    weekStart: "2026-11-01",
  });
});
