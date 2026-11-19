import { formatRange, periodFor, rangeError } from "./period";
it("includes today in trailing periods across month and leap-day boundaries", () => {
  expect(periodFor(7, new Date(2026, 0, 3))).toEqual({ from: "2025-12-28", to: "2026-01-03" });
  expect(periodFor(30, new Date(2024, 2, 1))).toEqual({ from: "2024-02-01", to: "2024-03-01" });
});
it("rejects impossible, reversed, overlong and future custom dates", () => {
  const now = new Date(2026, 10, 16);
  for (const [from, to] of [
    ["2026-02-30", "2026-03-01"],
    ["2026-01-03", "2026-01-01"],
    ["2020-01-01", "2026-01-01"],
    ["2026-11-01", "2026-11-17"],
  ])
    expect(rangeError(from!, to!, now)).toBeTruthy();
  expect(rangeError("2026-11-01", "2026-11-16", now)).toBeNull();
});

it("says a range in words, with the year once when both days share it", () => {
  const sameYear = formatRange("2026-01-11", "2026-01-15");
  expect(sameYear).toMatch(/Jan.*11.*Jan.*15.*2026/);
  expect(sameYear.match(/2026/g)).toHaveLength(1);
  expect(formatRange("2025-12-20", "2026-01-05")).toMatch(/2025.*2026/);
  expect(formatRange("2026-01-11", "2026-01-11")).not.toMatch(/–/);
});
