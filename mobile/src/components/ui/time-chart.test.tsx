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
  expect(screen.getByText(/Basil: 2026-01-03. 2.5 kg/)).toBeTruthy();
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

it("marks only changes in cumulative yield while keeping the line across empty days", async () => {
  const points = [
    { date: "2026-01-01", endDate: "2026-01-01", value: "0", cumulative: "0", count: 0 },
    { date: "2026-01-02", endDate: "2026-01-02", value: "2", cumulative: "2", count: 1 },
    { date: "2026-01-03", endDate: "2026-01-03", value: "0", cumulative: "2.000", count: 0 },
    { date: "2026-01-04", endDate: "2026-01-04", value: "3", cumulative: "5", count: 1 },
    { date: "2026-01-05", endDate: "2026-01-05", value: "0", cumulative: "5", count: 0 },
  ];
  const data = [{ id: "harvests", label: "Harvested", points }];
  await render(
    <TimeChart
      series={data}
      from="2026-01-01"
      to="2026-01-05"
      timeZone="UTC"
      unit="kg"
      mode="line"
      cumulative
      label="Harvest chart"
    />,
  );
  expect(screen.getAllByTestId(/^point-harvests-/)).toHaveLength(2);
  expect(screen.queryByTestId("point-harvests-0")).toBeNull();
  expect(screen.queryByTestId("point-harvests-2")).toBeNull();
  expect(screen.queryByTestId("point-harvests-4")).toBeNull();
  const geometry = chartGeometry(data, "2026-01-01", "2026-01-05", "UTC", true);
  for (const point of geometry.series[0]!.points) {
    expect(screen.getByTestId("line-harvests").props.d).toContain(`L${point.x},${point.y}`);
  }
  await fireEvent.press(screen.getByTestId("point-harvests-3"));
  expect(screen.getByText(/Harvested: 2026-01-04. 3 kg. Total 5 kg/)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Show data table" }));
  expect(screen.queryByText(/Harvested: 2026-01-03/)).toBeNull();
});
it("keeps a flat zero harvest line without dots and preserves repeated growth observations", async () => {
  const points = [
    { date: "2026-01-01", endDate: "2026-01-01", value: "0", cumulative: "0", count: 0 },
    { date: "2026-01-02", endDate: "2026-01-02", value: "0", cumulative: "0", count: 0 },
  ];
  const { rerender } = await render(
    <TimeChart
      series={[{ id: "test", label: "Test", points }]}
      from="2026-01-01"
      to="2026-01-02"
      timeZone="UTC"
      unit="kg"
      mode="line"
      cumulative
      label="Harvest chart"
    />,
  );
  expect(screen.getByTestId("line-test")).toBeTruthy();
  expect(screen.queryAllByTestId(/^point-test-/)).toHaveLength(0);
  expect(screen.queryByRole("button", { name: "Next value" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Show data table" }));
  expect(screen.queryByText(/^Test:/)).toBeNull();
  await rerender(
    <TimeChart
      series={[
        {
          id: "test",
          label: "Test",
          points: points.map((point) => ({ ...point, value: "10", count: 1 })),
        },
      ]}
      from="2026-01-01"
      to="2026-01-02"
      timeZone="UTC"
      unit="cm"
      mode="line"
      label="Growth chart"
    />,
  );
  expect(screen.getAllByTestId(/^point-test-/)).toHaveLength(2);
});

it.each(["line", "bars"] as const)(
  "skips empty harvest buckets when browsing %s and wraps both directions",
  async (mode) => {
    const points = [
      { date: "2026-01-01", endDate: "2026-01-01", value: "0", cumulative: "0", count: 0 },
      {
        date: "2026-01-02",
        endDate: "2026-01-02",
        value: "1.23456789",
        cumulative: "1.23456789",
        count: 1,
      },
      { date: "2026-01-03", endDate: "2026-01-03", value: "0", cumulative: "1.23456789", count: 0 },
      {
        date: "2026-01-04",
        endDate: "2026-01-04",
        value: "2.3456789",
        cumulative: "3.58024679",
        count: 2,
      },
      { date: "2026-01-05", endDate: "2026-01-05", value: "0", cumulative: "3.58024679", count: 0 },
    ];
    await render(
      <TimeChart
        series={[{ id: "yield", label: "Yield", points }]}
        from="2026-01-01"
        to="2026-01-05"
        timeZone="UTC"
        unit="lb"
        mode={mode}
        cumulative={mode === "line"}
        label="Harvest chart"
      />,
    );
    expect(screen.queryByTestId("selected-value-tooltip")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Next value" }));
    expect(screen.getByText(/Yield: 2026-01-02. 1.23 lb. Total 1.23 lb/)).toBeTruthy();
    expect(screen.getByText("1.23 lb")).toBeTruthy();
    const firstMarkerX = screen.getByTestId("selected-value-marker").props.cx;
    await fireEvent.press(screen.getByRole("button", { name: "Next value" }));
    expect(screen.getByText(/Yield: 2026-01-04. 2.35 lb. Total 3.58 lb/)).toBeTruthy();
    expect(screen.getByText(mode === "line" ? "3.58 lb" : "2.35 lb")).toBeTruthy();
    expect(screen.queryByText("1.23 lb")).toBeNull();
    expect(screen.getByTestId("selected-value-marker").props.cx).toBeGreaterThan(firstMarkerX);
    const tooltip = screen.getByTestId("selected-value-tooltip");
    const style = Object.assign({}, ...tooltip.props.style);
    expect(style.top).toBeGreaterThanOrEqual(0);
    expect(style.top).toBeLessThan(screen.getByTestId("selected-value-marker").props.cy);
    expect(style.left).toBeGreaterThanOrEqual(52);
    expect(style.left + style.width).toBeLessThanOrEqual(324);
    await fireEvent.press(screen.getByRole("button", { name: "Next value" }));
    expect(screen.getByText(/Yield: 2026-01-02/)).toBeTruthy();
    expect(screen.getByText("1.23 lb")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Previous value" }));
    expect(screen.getByText(/Yield: 2026-01-04/)).toBeTruthy();
    expect(screen.getByText(mode === "line" ? "3.58 lb" : "2.35 lb")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Show data table" }));
    expect(screen.getAllByText(/^Yield:/)).toHaveLength(3);
    expect(screen.queryByText(/Yield: 2026-01-03/)).toBeNull();
    expect(screen.queryByText(/Yield: 2026-01-05/)).toBeNull();
    expect(screen.queryByText(/23456789/)).toBeNull();
    await fireEvent.press(screen.getByTestId(mode === "line" ? "point-yield-1" : "bar-yield-1"));
    expect(screen.getAllByText(/Yield: 2026-01-02. 1.23 lb. Total 1.23 lb/)).toHaveLength(2);
    expect(screen.getByText("1.23 lb")).toBeTruthy();
    expect(screen.getByTestId("selected-value-marker").props.cx).toBe(firstMarkerX);
  },
);
it("rounds axis and harvest display values to the requested decimal precision", () => {
  expect([0, 2.75 / 3, (2.75 * 2) / 3, 2.75].map((value) => formatChartValue(value, 1))).toEqual([
    "0",
    "0.9",
    "1.8",
    "2.8",
  ]);
  expect(formatChartValue("1.23456789", 2)).toBe("1.23");
  expect(formatChartValue("2.3456789", 2)).toBe("2.35");
  expect(formatChartValue("0.00000001", 2)).toBe("0");
});
