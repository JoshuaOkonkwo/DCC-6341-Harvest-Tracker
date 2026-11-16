import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { StatisticsScreen } from "./statistics-screen";
import { getStatistics, listStatisticsChoices, type StatisticsChart } from "./api";
jest.mock("./api", () => ({ getStatistics: jest.fn(), listStatisticsChoices: jest.fn() }));
jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  useFocusEffect: (effect: () => void) => {
    const React = jest.requireActual("react");
    React.useEffect(effect, [effect]);
  },
}));
const dataset: StatisticsChart = {
  kind: "harvests",
  filters: { from: "2026-01-01", to: "2026-01-31", timeZone: "UTC" },
  bucket: "day",
  metric: null,
  unit: "kg",
  metrics: [],
  units: ["kg", "g"],
  series: [
    {
      id: "harvests",
      label: "Harvested",
      latest: "2",
      change: null,
      points: [
        { date: "2026-01-02", endDate: "2026-01-02", value: "2", cumulative: "2", count: 1 },
      ],
    },
  ],
  total: "2",
  recordCount: 1,
  excludedCount: 0,
};
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(listStatisticsChoices).mockImplementation(async (kind) => ({
    items:
      kind === "gardens"
        ? [{ id: "garden", label: "Back yard" }]
        : kind === "crops"
          ? [{ id: "basil", label: "Basil" }]
          : [{ id: "plant", label: "Basil / Bed A" }],
    nextCursor: null,
  }));
  jest.mocked(getStatistics).mockImplementation(async (kind, filters) =>
    kind === "harvests"
      ? { ...dataset, filters, unit: filters.unit ?? "kg" }
      : {
          ...dataset,
          kind,
          filters,
          metric: "height",
          unit: "cm",
          metrics: [{ id: "height", label: "Height" }],
          units: ["cm", "mm"],
          series: [
            {
              id: "plant",
              label: "Basil / Bed A",
              points: [{ date: "2026-01-02", endDate: "2026-01-02", value: "10", count: 1 }],
              latest: "10",
              change: null,
            },
          ],
        },
  );
});
it("uses the shared page header and switches between cumulative yields and bars", async () => {
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("Cumulative yield")).toBeTruthy());
  expect(screen.getByRole("header", { name: "Statistics" })).toBeTruthy();
  await fireEvent.press(screen.getByRole("radio", { name: "Per day" }));
  expect(screen.getByText("Harvested per day")).toBeTruthy();
  expect(screen.getByTestId("bar-harvests-0")).toBeTruthy();
});
it("changes period and unit and sends those filters to the API", async () => {
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("Cumulative yield")).toBeTruthy());
  await fireEvent.press(screen.getByRole("radio", { name: "7 days" }));
  await waitFor(() => {
    const filters = jest.mocked(getStatistics).mock.calls.at(-1)![1];
    expect((Date.parse(filters.to) - Date.parse(filters.from)) / 86400000).toBe(6);
  });
  await fireEvent.press(screen.getByRole("button", { name: "Unit: kg" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "g" })).toBeTruthy());
  await fireEvent.press(screen.getByRole("button", { name: "g" }));
  await waitFor(() => expect(jest.mocked(getStatistics).mock.calls.at(-1)![1].unit).toBe("g"));
});
it("defaults growth to a crop and planting and renders measurement controls", async () => {
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("Cumulative yield")).toBeTruthy());
  await fireEvent.press(screen.getByRole("radio", { name: "Growth" }));
  await waitFor(() => expect(screen.getByText("Growth over time")).toBeTruthy());
  expect(screen.getByRole("button", { name: "Measurement: Height" })).toBeTruthy();
  expect(jest.mocked(getStatistics).mock.calls.at(-1)![1]).toMatchObject({
    crop: "basil",
    plantingIds: "plant",
  });
});
it("offers garden creation without requesting charts when there are no personal gardens", async () => {
  jest.mocked(listStatisticsChoices).mockResolvedValue({ items: [], nextCursor: null });
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("Your garden story starts here")).toBeTruthy());
  await fireEvent.press(screen.getByRole("button", { name: "Create a garden" }));
  expect(router.push).toHaveBeenCalledWith("/gardens/new");
  expect(getStatistics).not.toHaveBeenCalled();
});
it("validates custom dates before applying them", async () => {
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("Cumulative yield")).toBeTruthy());
  await fireEvent.press(screen.getByRole("radio", { name: "Custom" }));
  await fireEvent.changeText(screen.getByLabelText("From"), "2026-02-30");
  await fireEvent.press(screen.getByRole("button", { name: "Apply dates" }));
  expect(screen.getByText("Use valid dates in YYYY-MM-DD format.")).toBeTruthy();
});
it("retains data with retry after a same-filter failure", async () => {
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("Cumulative yield")).toBeTruthy());
  jest.mocked(getStatistics).mockRejectedValueOnce(new Error("Offline"));
  await fireEvent.press(screen.getByRole("button", { name: "Refresh statistics" }));
  await waitFor(() => expect(screen.getByText("Offline")).toBeTruthy());
  expect(screen.getByText("Cumulative yield")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(screen.queryByText("Offline")).toBeNull());
});
it("shows an honest no-harvest state", async () => {
  jest.mocked(getStatistics).mockResolvedValue({ ...dataset, recordCount: 0, total: "0" });
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("No harvests in this range")).toBeTruthy());
  expect(screen.queryByTestId("line-harvests")).toBeNull();
});
