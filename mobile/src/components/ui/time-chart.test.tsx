import { fireEvent, render, screen } from "@testing-library/react-native";
import { TimeChart } from "./time-chart";
import { chartGeometry, formatChartValue } from "./time-chart-geometry";
const series = [
  {
    id: "basil",
    label: "Basil",
    points: [
      { date: "2026-01-01", endDate: "2026-01-01", value: "0", cumulative: "0", count: 0 },
      { date: "2026-01-03", endDate: "2026-01-03", value: "2.500", cumulative: "2.500", count: 1 },
    ],
  },
];
it("positions known data in chronological order with a zero baseline", () => {
  const plot = chartGeometry(series, "2026-01-01", "2026-01-03", "UTC", true);
  expect(plot.series[0]!.points[0]!.x).toBeLessThan(plot.series[0]!.points[1]!.x);
  expect(plot.series[0]!.points[0]!.y).toBe(plot.bottom);
  expect(plot.series[0]!.points[1]!.y).toBeLessThan(plot.bottom);
});
it("keeps all-zero, single-point and extreme-value geometry finite", () => {
  for (const value of ["0", "0.00000001", "99999999999999999999"]) {
    const plot = chartGeometry(
      [
        {
          id: "x",
          label: "Test",
          points: [{ date: "2026-01-01", endDate: "2026-01-01", value, count: 1 }],
        },
      ],
      "2026-01-01",
      "2026-01-01",
      "UTC",
      false,
      240,
    );
    expect(Number.isFinite(plot.series[0]!.points[0]!.x)).toBe(true);
    expect(Number.isFinite(plot.series[0]!.points[0]!.y)).toBe(true);
  }
  expect(formatChartValue("0.00000001")).toBe("1.00e-8");
});
it("lets people browse precise values without touching the SVG and expand a data table", async () => {
  await render(
    <TimeChart
      series={series}
      from="2026-01-01"
      to="2026-01-03"
      timeZone="UTC"
      unit="kg"
      mode="line"
      cumulative
      label="Harvest chart"
    />,
  );
  await fireEvent.press(screen.getByRole("button", { name: "Next value" }));
  expect(screen.getByText(/Basil: 2026-01-01. 0 kg/)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Next value" }));
  expect(screen.getByText(/Basil: 2026-01-03. 2.5 kg. Total 2.5 kg/)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Show data table" }));
  expect(screen.getAllByText(/Basil: 2026-01-03/)).toHaveLength(2);
});
it("renders bar heights from period values rather than cumulative totals", async () => {
  await render(
    <TimeChart
      series={series}
      from="2026-01-01"
      to="2026-01-03"
      timeZone="UTC"
      unit="kg"
      mode="bars"
      label="Harvest chart"
    />,
  );
  expect(screen.getByTestId("bar-basil-0").props.height).toBe(0);
  expect(screen.getByTestId("bar-basil-1").props.height).toBeGreaterThan(0);
});
