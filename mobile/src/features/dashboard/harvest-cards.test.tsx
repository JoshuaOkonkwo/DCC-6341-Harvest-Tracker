import { render, screen } from "@testing-library/react-native";
import { HarvestSummaryCard } from "./harvest-summary-card";
import { WeeklyYieldCard } from "./weekly-yield-card";
it("renders actual crop amounts and weekly totals instead of empty placeholders", async () => {
  await render(
    <>
      <HarvestSummaryCard harvests={[{ cropName: "Basil", quantity: 1.25, unit: "kg" }]} />
      <WeeklyYieldCard totals={[{ quantity: 3.8, unit: "kg" }]} />
    </>,
  );
  expect(screen.getByText("1.25")).toBeTruthy();
  expect(screen.getByText("3.8")).toBeTruthy();
  expect(screen.queryByText("No harvests logged today.")).toBeNull();
  expect(screen.queryByText("No yield logged this week.")).toBeNull();
});
it("does not round small positive converted totals to zero", async () => {
  await render(
    <>
      <HarvestSummaryCard harvests={[{ cropName: "Basil", quantity: 0.001, unit: "kg" }]} />
      <WeeklyYieldCard totals={[{ quantity: 0.001, unit: "kg" }]} />
    </>,
  );
  expect(screen.getAllByText("0.001")).toHaveLength(2);
});
