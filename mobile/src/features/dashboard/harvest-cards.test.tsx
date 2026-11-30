import { render, screen } from "@testing-library/react-native";
import { formatAgo, formatDay, thisWeek } from "./format";
import { LatestHarvestCard } from "./latest-harvest-card";
import { WeeklyYieldCard } from "./weekly-yield-card";

const harvest = {
  id: "harvest-5",
  plantingId: "planting-8",
  cropName: "Basil",
  variety: null,
  quantity: 1.25,
  unit: "kg",
  harvestedOn: "2026-01-15",
  gardenName: "Back yard",
  bedName: "Bed A",
};
const now = new Date(2026, 0, 15, 9);

it("renders the latest harvest and weekly totals", async () => {
  await render(
    <>
      <LatestHarvestCard harvest={harvest} now={now} onPress={jest.fn()} />
      <WeeklyYieldCard totals={[{ quantity: 3.8, unit: "kg" }]} onPress={jest.fn()} />
    </>,
  );
  expect(screen.getByText("Today")).toBeTruthy();
  expect(screen.getByText("1.25 kg")).toBeTruthy();
  expect(screen.getByText("Basil")).toBeTruthy();
  expect(screen.getByText("3.8 kg")).toBeTruthy();
  expect(screen.queryByText("Nothing harvested yet this week.")).toBeNull();
});
it("does not round small positive amounts to zero", async () => {
  await render(
    <>
      <LatestHarvestCard harvest={{ ...harvest, quantity: 0.001 }} now={now} onPress={jest.fn()} />
      <WeeklyYieldCard totals={[{ quantity: 0.001, unit: "kg" }]} onPress={jest.fn()} />
    </>,
  );
  expect(screen.getAllByText("0.001 kg")).toHaveLength(2);
});
it("says when, in words", () => {
  expect(formatDay("2026-01-15", now)).toBe("Today");
  expect(formatDay("2026-01-14", now)).toBe("Yesterday");
  expect(formatDay("2026-01-02", now)).toMatch(/Jan/);
  expect(formatAgo(new Date(2026, 0, 15, 7).toISOString(), now)).toBe("today");
  expect(formatAgo(new Date(2026, 0, 14, 22).toISOString(), now)).toBe("yesterday");
  expect(formatAgo(new Date(2026, 0, 12, 12).toISOString(), now)).toBe("3 days ago");
  expect(formatAgo(new Date(2026, 0, 1, 12).toISOString(), now)).toMatch(/^on .*Jan/);
});
it("runs the week from Sunday to today", () => {
  expect(thisWeek(now)).toEqual({ from: "2026-01-11", to: "2026-01-15" });
  expect(thisWeek(new Date(2026, 0, 11, 8))).toEqual({ from: "2026-01-11", to: "2026-01-11" });
});
