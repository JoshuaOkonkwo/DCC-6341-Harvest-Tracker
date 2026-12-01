import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { formatRange } from "./period";
import { StatisticsScreen } from "./statistics-screen";
import { getStatistics, listStatisticsChoices, type StatisticsChart } from "./api";
jest.mock("./api", () => ({ getStatistics: jest.fn(), listStatisticsChoices: jest.fn() }));
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  useLocalSearchParams: () => mockParams,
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
  plantings: [],
};
// What the caller may record on the plantings a test asks about. Tests change it.
let mockRights = { canAddHarvest: true, canAddObservation: true };
const rightsFor = (plantingIds?: string) =>
  (plantingIds?.split(",") ?? []).map((id) => ({ id, ...mockRights }));
beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  mockRights = { canAddHarvest: true, canAddObservation: true };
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
      ? {
          ...dataset,
          filters,
          unit: filters.unit ?? "kg",
          plantings: rightsFor(filters.plantingIds),
        }
      : {
          ...dataset,
          kind,
          plantings: rightsFor(filters.plantingIds),
          filters,
          metric: "height",
          unit: "cm",
          metrics: [{ id: "height", label: "height" }],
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
  await waitFor(() => expect(screen.getByText("harvested")).toBeTruthy());
  expect(screen.getByRole("header", { name: "Statistics" })).toBeTruthy();
  // The total leads, above the chart.
  expect(screen.getByText("2 kg")).toBeTruthy();
  expect(screen.getByText("harvest")).toBeTruthy();
  // The page shows controls and the chart, not paragraphs explaining them.
  for (const gone of [
    "A closer look at your personal gardens",
    "Your harvest, over time",
    /^Only weights/,
    "Daily values",
    /^Defaults to the most frequently recorded/,
  ])
    expect(screen.queryByText(gone)).toBeNull();
  // The chart's title is its menu.
  await fireEvent.press(screen.getByRole("button", { name: "Chart: Running total" }));
  await fireEvent.press(screen.getByRole("radio", { name: "Per day" }));
  expect(screen.getByTestId("bar-harvests-0")).toBeTruthy();
});
it("changes period and unit and sends those filters to the API", async () => {
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("harvested")).toBeTruthy());
  await fireEvent.press(screen.getByRole("radio", { name: "Last 7 days" }));
  await waitFor(() => {
    const filters = jest.mocked(getStatistics).mock.calls.at(-1)![1];
    expect((Date.parse(filters.to) - Date.parse(filters.from)) / 86400000).toBe(6);
  });
  await fireEvent.press(screen.getByRole("button", { name: "Unit: kg" }));
  await waitFor(() => expect(screen.getByRole("radio", { name: "g" })).toBeTruthy());
  await fireEvent.press(screen.getByRole("radio", { name: "g" }));
  await waitFor(() => expect(jest.mocked(getStatistics).mock.calls.at(-1)![1].unit).toBe("g"));
});
it("defaults growth to a crop and planting and renders measurement controls", async () => {
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("harvested")).toBeTruthy());
  await fireEvent.press(screen.getByRole("radio", { name: "Growth" }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Measurement: Height" })).toBeTruthy(),
  );
  expect(screen.getByRole("button", { name: "Measurement: Height" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Compare yield" })).toBeNull();
  expect(jest.mocked(getStatistics).mock.calls.at(-1)![1]).toMatchObject({
    crop: "basil",
    plantingIds: "plant",
  });
});
it("offers garden creation without requesting charts when there are no gardens", async () => {
  jest.mocked(listStatisticsChoices).mockResolvedValue({ items: [], nextCursor: null });
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("No gardens yet")).toBeTruthy());
  await fireEvent.press(screen.getByRole("button", { name: "Create a garden" }));
  expect(router.push).toHaveBeenCalledWith("/gardens/new");
  expect(getStatistics).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Compare yield" })).toBeNull();
});
it("validates custom dates before applying them", async () => {
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("harvested")).toBeTruthy());
  await fireEvent.press(screen.getByRole("radio", { name: "Choose dates" }));
  await fireEvent.changeText(screen.getByLabelText("From"), "2026-02-30");
  await fireEvent.press(screen.getByRole("button", { name: "Apply dates" }));
  expect(screen.getByText("Use valid dates in YYYY-MM-DD format.")).toBeTruthy();
});
// The page's pull-to-refresh control, read off its scroll view: the test renderer draws the
// control itself without its props.
function pullControl() {
  let node = screen.getByText("harvested").parent;
  while (node && !("refreshControl" in node.props)) node = node.parent;
  return node!.props.refreshControl.props as { refreshing: boolean; onRefresh: () => void };
}
it("has no refresh button, and pulling down loads the charts again with the spinner", async () => {
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("harvested")).toBeTruthy());
  expect(screen.queryByRole("button", { name: "Refresh statistics" })).toBeNull();
  const calls = jest.mocked(getStatistics).mock.calls.length;
  let finish!: (chart: StatisticsChart) => void;
  jest.mocked(getStatistics).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  await act(async () => pullControl().onRefresh());
  expect(jest.mocked(getStatistics).mock.calls.length).toBe(calls + 1);
  expect(pullControl().refreshing).toBe(true);
  await act(async () => finish(dataset));
  await waitFor(() => expect(pullControl().refreshing).toBe(false));
});
it("retains data with retry after a same-filter failure", async () => {
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("harvested")).toBeTruthy());
  jest.mocked(getStatistics).mockRejectedValueOnce(new Error("Offline"));
  await act(async () => pullControl().onRefresh());
  await waitFor(() => expect(screen.getByText("Offline")).toBeTruthy());
  expect(screen.getByText("harvested")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(screen.queryByText("Offline")).toBeNull());
});
it("shows an honest no-harvest state", async () => {
  jest.mocked(getStatistics).mockResolvedValue({ ...dataset, recordCount: 0, total: "0" });
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("No harvest weights in this range")).toBeTruthy());
  expect(screen.queryByTestId("line-harvests")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Compare yield" }));
  expect(router.push).toHaveBeenCalledWith("/plantings/plant/harvests/compare");
});

it("shows one planting at a time and restores native weight defaults when switching", async () => {
  jest.mocked(listStatisticsChoices).mockImplementation(async (kind, filters) => ({
    items:
      kind === "gardens"
        ? [{ id: "garden", label: "Back yard" }]
        : filters?.limit === 1
          ? [{ id: "plant", label: "Basil / Bed A" }]
          : [
              { id: "plant", label: "Basil / Bed A" },
              { id: "other", label: "Tomato / Bed B" },
            ],
    nextCursor: null,
  }));
  jest.mocked(getStatistics).mockImplementation(async (_, filters) => ({
    ...dataset,
    filters,
    unit: filters.unit ?? (filters.plantingIds === "plant" ? "g" : "lb"),
    units: ["g", "kg", "oz", "lb"],
  }));
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Unit: g" })).toBeTruthy());
  expect(screen.getAllByTestId("line-harvests")).toHaveLength(1);
  expect(jest.mocked(getStatistics).mock.calls.at(-1)![1].plantingIds).toBe("plant");
  await fireEvent.press(screen.getByRole("button", { name: "Compare yield" }));
  expect(router.push).toHaveBeenLastCalledWith("/plantings/plant/harvests/compare");
  await fireEvent.press(screen.getByRole("button", { name: "Unit: g" }));
  await fireEvent.press(screen.getByRole("radio", { name: "kg" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Unit: kg" })).toBeTruthy());
  await fireEvent.press(screen.getByRole("button", { name: "Change what's charted" }));
  await fireEvent.press(screen.getByRole("button", { name: "Planting: Basil / Bed A" }));
  await waitFor(() => expect(screen.getByRole("radio", { name: "Tomato / Bed B" })).toBeTruthy());
  expect(screen.queryByRole("radio", { name: "All" })).toBeNull();
  expect(screen.queryByText(/Choose up to three/)).toBeNull();
  await fireEvent.press(screen.getByRole("radio", { name: "Tomato / Bed B" }));
  await fireEvent.press(screen.getByRole("button", { name: "Done" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Unit: lb" })).toBeTruthy());
  expect(screen.getAllByTestId("line-harvests")).toHaveLength(1);
  expect(jest.mocked(getStatistics).mock.calls.at(-1)![1]).toMatchObject({
    plantingIds: "other",
    unit: undefined,
  });
  await fireEvent.press(screen.getByRole("button", { name: "Compare yield" }));
  expect(router.push).toHaveBeenLastCalledWith("/plantings/other/harvests/compare");
  await fireEvent.press(screen.getByRole("button", { name: "Change what's charted" }));
  await fireEvent.press(screen.getByRole("button", { name: "Planting: Tomato / Bed B" }));
  await waitFor(() => expect(screen.getByRole("radio", { name: "Basil / Bed A" })).toBeTruthy());
  await fireEvent.press(screen.getByRole("radio", { name: "Basil / Bed A" }));
  await fireEvent.press(screen.getByRole("button", { name: "Done" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Unit: g" })).toBeTruthy());
  expect(screen.getAllByTestId("line-harvests")).toHaveLength(1);
});
it("reaches later plantings through selector pagination without rendering extra graphs", async () => {
  jest.mocked(listStatisticsChoices).mockImplementation(async (kind, filters) => ({
    items:
      kind === "gardens"
        ? [{ id: "garden", label: "Back yard" }]
        : filters?.cursor
          ? [{ id: "later", label: "Later planting" }]
          : [{ id: "plant", label: "Basil / Bed A" }],
    nextCursor: kind === "plantings" && !filters?.cursor ? "next-page" : null,
  }));
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("harvested")).toBeTruthy());
  await fireEvent.press(screen.getByRole("button", { name: "Change what's charted" }));
  await fireEvent.press(screen.getByRole("button", { name: "Planting: Basil / Bed A" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Load more" })).toBeTruthy());
  await fireEvent.press(screen.getByRole("button", { name: "Load more" }));
  await waitFor(() => expect(screen.getByRole("radio", { name: "Later planting" })).toBeTruthy());
  await fireEvent.press(screen.getByRole("radio", { name: "Later planting" }));
  await waitFor(() =>
    expect(jest.mocked(getStatistics).mock.calls.at(-1)![1].plantingIds).toBe("later"),
  );
  expect(screen.getAllByTestId("line-harvests")).toHaveLength(1);
});
it("shows excluded count-only harvests with a recording action and no graph", async () => {
  jest.mocked(getStatistics).mockImplementation(async (_, filters) => ({
    ...dataset,
    filters,
    unit: null,
    units: [],
    series: [],
    recordCount: 0,
    excludedCount: 2,
    plantings: rightsFor(filters.plantingIds),
  }));
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("No harvest weights in this range")).toBeTruthy());
  expect(screen.queryByRole("image")).toBeNull();
  expect(screen.getByText(/2 harvests were recorded without a supported weight unit/)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Record a harvest" }));
  expect(router.push).toHaveBeenCalledWith("/plantings/plant/harvests/new");
});

it("opens on the range Home asks for, showing the harvests over exactly those days", async () => {
  mockParams = { from: "2026-01-11", to: "2026-01-15", at: "1" };
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("harvested")).toBeTruthy());
  expect(screen.getByText(formatRange("2026-01-11", "2026-01-15"))).toBeTruthy();
  const [kind, filters] = jest.mocked(getStatistics).mock.calls.at(-1)!;
  expect(kind).toBe("harvests");
  expect(filters).toMatchObject({ from: "2026-01-11", to: "2026-01-15" });
});
it("ignores a range that isn't valid", async () => {
  mockParams = { from: "2026-01-15", to: "2026-01-11", at: "1" };
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("harvested")).toBeTruthy());
  expect(screen.queryByText(formatRange("2026-01-15", "2026-01-11"))).toBeNull();
});

it("offers quiet shortcuts to the charted planting: open it, and record the next harvest", async () => {
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("harvested")).toBeTruthy());
  await fireEvent.press(screen.getByRole("button", { name: "Record a harvest of Basil / Bed A" }));
  expect(router.push).toHaveBeenCalledWith("/plantings/plant/harvests/new");
  await fireEvent.press(screen.getByRole("button", { name: "Open Basil / Bed A" }));
  expect(router.push).toHaveBeenCalledWith("/plantings/plant");
});
it("offers to add an observation to each planting on the growth chart", async () => {
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("harvested")).toBeTruthy());
  await fireEvent.press(screen.getByRole("radio", { name: "Growth" }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Measurement: Height" })).toBeTruthy(),
  );
  await fireEvent.press(
    screen.getByRole("button", { name: "Add an observation to Basil / Bed A" }),
  );
  expect(router.push).toHaveBeenCalledWith("/plantings/plant/observations/new");
});
it("only offers to record where the caller may, such as not to a Viewer", async () => {
  mockRights = { canAddHarvest: false, canAddObservation: false };
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("harvested")).toBeTruthy());
  expect(screen.getByRole("button", { name: "Open Basil / Bed A" })).toBeTruthy();
  expect(screen.queryByText("Record a harvest")).toBeNull();
});
it("hides the empty chart's record button from someone who can't record", async () => {
  mockRights = { canAddHarvest: false, canAddObservation: false };
  jest.mocked(getStatistics).mockImplementation(async (_kind, filters) => ({
    ...dataset,
    filters,
    recordCount: 0,
    total: "0",
    plantings: rightsFor(filters.plantingIds),
  }));
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("No harvest weights in this range")).toBeTruthy());
  expect(screen.queryByRole("button", { name: "Record a harvest" })).toBeNull();
});

it("names what's charted in one line, with the choices in a popup behind Change", async () => {
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("harvested")).toBeTruthy());
  expect(screen.getByText("Basil / Bed A")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Garden:/ })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Change what's charted" }));
  expect(screen.getByRole("button", { name: "Garden: All" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Crop: All" })).toBeTruthy();
  // A row opens its options in the same popup, with Back to the rows.
  await fireEvent.press(screen.getByRole("button", { name: "Crop: All" }));
  await waitFor(() => expect(screen.getByRole("radio", { name: "Basil" })).toBeTruthy());
  expect(screen.queryByRole("button", { name: "Garden: All" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Back" }));
  expect(screen.getByRole("button", { name: "Garden: All" })).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Done" }));
  expect(screen.queryByRole("button", { name: /^Garden:/ })).toBeNull();
});
it("lists each growth planting once, with its latest value, under the chart", async () => {
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("harvested")).toBeTruthy());
  await fireEvent.press(screen.getByRole("radio", { name: "Growth" }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Measurement: Height" })).toBeTruthy(),
  );
  expect(screen.getByText("Basil")).toBeTruthy();
  expect(screen.getByText("All gardens, 1 planting")).toBeTruthy();
  expect(screen.getAllByText("Basil / Bed A")).toHaveLength(1);
  expect(screen.getByText("10 cm")).toBeTruthy();
});
it("leads with the total and the number of harvests, shortening a huge total to fit", async () => {
  jest.mocked(getStatistics).mockImplementation(async (_kind, filters) => ({
    ...dataset,
    filters,
    total: "1234567",
    recordCount: 3,
    plantings: rightsFor(filters.plantingIds),
  }));
  await render(<StatisticsScreen />);
  await waitFor(() => expect(screen.getByText("1.2M kg")).toBeTruthy());
  expect(screen.getByText("3")).toBeTruthy();
  expect(screen.getByText("harvests")).toBeTruthy();
  expect(screen.getByRole("radio", { name: "Last 30 days" }).props.accessibilityState).toEqual({
    checked: true,
  });
});

it("opens Harvest reports with the current garden when one is selected", async () => {
  await render(<StatisticsScreen />);
  const reports = await screen.findByRole("button", { name: "Harvest reports" });
  await fireEvent.press(reports);
  expect(router.push).toHaveBeenLastCalledWith({ pathname: "/harvest-reports", params: {} });

  await fireEvent.press(screen.getByRole("button", { name: "Change what's charted" }));
  await fireEvent.press(screen.getByRole("button", { name: "Garden: All" }));
  await fireEvent.press(await screen.findByRole("radio", { name: "Back yard" }));
  await fireEvent.press(screen.getByRole("button", { name: "Done" }));
  await fireEvent.press(screen.getByRole("button", { name: "Harvest reports" }));
  expect(router.push).toHaveBeenLastCalledWith({
    pathname: "/harvest-reports",
    params: { gardenId: "garden", gardenName: "Back yard" },
  });
});
