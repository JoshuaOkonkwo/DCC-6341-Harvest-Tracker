import { fireEvent, render, screen } from "@testing-library/react-native";
import DashboardScreen from "./dashboard-screen";
import { useDashboard } from "./useDashboard";
import type { DashboardSummary } from "./types";
jest.mock("./useDashboard", () => ({ useDashboard: jest.fn() }));
const community: NonNullable<DashboardSummary["community"]> = {
  id: "org-17",
  name: "Garden Club",
  logoUrl: null,
  roleName: "Contributor",
  isOwner: false,
  memberCount: 4,
  workGardenCount: 3,
  viewOnlyGardenCount: 1,
  lastActivity: { kind: "harvest", cropName: "Kale", at: "2026-01-13T10:00:00.000Z" },
};
const latestHarvest: NonNullable<DashboardSummary["latestHarvest"]> = {
  id: "harvest-5",
  plantingId: "planting-8",
  cropName: "Basil",
  variety: "Genovese",
  quantity: 0.3,
  unit: "kg",
  harvestedOn: "2026-01-14",
  gardenName: "Back yard",
  bedName: "Bed A",
};
const summary: DashboardSummary = {
  profile: { firstName: "Maya", lastName: "Chen" },
  gardenCount: 2,
  gardenSnapshot: { id: "garden-42", name: "Back yard", plantCount: 3 },
  latestHarvest,
  weeklyYield: [{ quantity: 0.8, unit: "kg" }],
  dailyYield: [
    { day: "2026-01-11", kg: 0 },
    { day: "2026-01-12", kg: 0.5 },
    { day: "2026-01-13", kg: 0 },
    { day: "2026-01-14", kg: 0.3 },
    { day: "2026-01-15", kg: 0 },
  ],
  recentPlantings: [],
  organizationCount: 1,
  community,
};
// Thursday 15 January 2026, so the week runs from Sunday the 11th.
const now = new Date(2026, 0, 15, 9);
function setup(data: DashboardSummary | null = summary, overrides = {}) {
  const state = {
    data,
    loading: false,
    refreshing: false,
    error: null,
    now,
    refresh: jest.fn(),
    ...overrides,
  };
  jest.mocked(useDashboard).mockReturnValue(state);
  const actions = {
    onCreateGarden: jest.fn(),
    onOpenGarden: jest.fn(),
    onOpenCommunity: jest.fn(),
    onOpenOrganizations: jest.fn(),
    onOpenPlanting: jest.fn(),
    onOpenYield: jest.fn(),
  };
  return { state, actions };
}
beforeEach(() => jest.clearAllMocks());
it("shows loading before data arrives", async () => {
  const { actions } = setup(null, { loading: true });
  await render(<DashboardScreen {...actions} />);
  expect(screen.getByText(/Loading your dashboard/)).toBeTruthy();
  expect(screen.queryByText("Garden snapshot")).toBeNull();
});
it("offers retry when the initial request fails", async () => {
  const { state, actions } = setup(null, { error: "Unavailable" });
  await render(<DashboardScreen {...actions} />);
  expect(screen.getByText("Unavailable")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(state.refresh).toHaveBeenCalledTimes(1);
});
it("shows only first-garden guidance to someone with no garden and no organization", async () => {
  const { actions } = setup({
    ...summary,
    gardenCount: 0,
    gardenSnapshot: null,
    latestHarvest: null,
    weeklyYield: [],
    organizationCount: 0,
    community: null,
  });
  await render(<DashboardScreen {...actions} />);
  expect(screen.getByText("No gardens yet")).toBeTruthy();
  expect(screen.queryByText("Garden Club")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Create a garden" }));
  expect(actions.onCreateGarden).toHaveBeenCalledTimes(1);
});
it("shows the organization to someone without a garden of their own, with a way to start one", async () => {
  const { actions } = setup({
    ...summary,
    gardenCount: 0,
    gardenSnapshot: null,
    latestHarvest: null,
    weeklyYield: [],
  });
  await render(<DashboardScreen {...actions} />);
  expect(screen.getByText("Garden Club")).toBeTruthy();
  expect(screen.getByText("Start a garden of your own")).toBeTruthy();
  expect(screen.queryByText("Latest harvest")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Create a garden" }));
  expect(actions.onCreateGarden).toHaveBeenCalledTimes(1);
});
it("shows the latest harvest and this week's yield, opening the planting and the week's statistics", async () => {
  const { actions } = setup();
  await render(<DashboardScreen {...actions} />);
  expect(screen.getByText("Yesterday")).toBeTruthy();
  expect(screen.getByText("0.3 kg")).toBeTruthy();
  expect(screen.getByText("Basil (Genovese)")).toBeTruthy();
  expect(screen.getByText("Back yard, Bed A")).toBeTruthy();
  expect(screen.getByText("0.8 kg")).toBeTruthy();
  expect(screen.getByRole("header", { name: "Yield this week" })).toBeTruthy();

  await fireEvent.press(screen.getByRole("button", { name: /^Latest harvest/ }));
  expect(actions.onOpenPlanting).toHaveBeenCalledWith("planting-8");
  await fireEvent.press(screen.getByRole("button", { name: /yield/ }));
  expect(actions.onOpenYield).toHaveBeenCalledWith({ from: "2026-01-11", to: "2026-01-15" });
});
it("says nothing was harvested this week when the latest harvest is older", async () => {
  const { actions } = setup({
    ...summary,
    latestHarvest: { ...latestHarvest, harvestedOn: "2026-01-02" },
    weeklyYield: [],
  });
  await render(<DashboardScreen {...actions} />);
  expect(screen.getByText("Nothing harvested yet this week.")).toBeTruthy();
});
it("has no greeting or focus card above the content", async () => {
  const { actions } = setup();
  await render(<DashboardScreen {...actions} />);
  expect(screen.queryByText(/^Good (morning|afternoon|evening)/)).toBeNull();
  expect(screen.queryByText("A little care goes a long way")).toBeNull();
  expect(screen.queryByRole("button", { name: "Open profile" })).toBeNull();
});
it("leaves the harvest cards out for someone who has never harvested", async () => {
  const { actions } = setup({ ...summary, latestHarvest: null, weeklyYield: [] });
  await render(<DashboardScreen {...actions} />);
  expect(screen.queryByText("Latest harvest")).toBeNull();
  expect(screen.queryByText("Yield this week")).toBeNull();
  expect(screen.queryByText("Nothing harvested yet this week.")).toBeNull();
  expect(screen.getByText("Back yard")).toBeTruthy();
});
it("shows the organization as it is for the person: role, gardens, and last activity", async () => {
  const { actions } = setup();
  await render(<DashboardScreen {...actions} />);
  expect(screen.getByText("Your organization")).toBeTruthy();
  expect(screen.getByText("Contributor")).toBeTruthy();
  expect(screen.getByText("4 members")).toBeTruthy();
  expect(screen.getByText("3 gardens you can work in, 1 view only")).toBeTruthy();
  expect(screen.getByText("You harvested Kale 2 days ago.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /See all/ })).toBeNull();
});
it("shows the organization's logo on its card when it has one", async () => {
  const { actions } = setup(summary);
  const view = await render(<DashboardScreen {...actions} />);
  expect(screen.queryByTestId("community-logo", { includeHiddenElements: true })).toBeNull();

  setup({ ...summary, community: { ...community, logoUrl: "https://example.test/logo.jpg" } });
  await view.rerender(<DashboardScreen {...actions} />);
  expect(
    screen.getByTestId("community-logo", { includeHiddenElements: true }).props.source,
  ).toEqual([{ uri: "https://example.test/logo.jpg" }]);
});
it("describes view-only access and the owner plainly", async () => {
  const { actions } = setup({
    ...summary,
    community: { ...community, workGardenCount: 0, viewOnlyGardenCount: 2, lastActivity: null },
  });
  const view = await render(<DashboardScreen {...actions} />);
  expect(screen.getByText("2 gardens, view only")).toBeTruthy();
  expect(screen.queryByText(/^You /)).toBeNull();

  setup({ ...summary, community: { ...community, roleName: "Manager", isOwner: true } });
  await view.rerender(<DashboardScreen {...actions} />);
  expect(screen.getByText("Owner")).toBeTruthy();
});
it("counts the organizations and opens them all from Home", async () => {
  const { actions } = setup({ ...summary, organizationCount: 3 });
  await render(<DashboardScreen {...actions} />);
  expect(screen.getByText("Organizations")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "See all 3 organizations" }));
  expect(actions.onOpenOrganizations).toHaveBeenCalledTimes(1);
});
it("opens the displayed garden and organization", async () => {
  const { actions } = setup();
  await render(<DashboardScreen {...actions} />);
  await fireEvent.press(screen.getByRole("button", { name: "Open Back yard" }));
  expect(actions.onOpenGarden).toHaveBeenCalledWith("garden-42");
  await fireEvent.press(screen.getByRole("button", { name: "Open Garden Club" }));
  expect(actions.onOpenCommunity).toHaveBeenCalledWith("org-17");
});
it("omits the organization without a membership", async () => {
  const { actions } = setup({ ...summary, organizationCount: 0, community: null });
  await render(<DashboardScreen {...actions} />);
  expect(screen.getByText("Back yard")).toBeTruthy();
  expect(screen.queryByText("Your organization")).toBeNull();
});
it("keeps existing resources visible after a refresh error and offers retry", async () => {
  const { actions, state } = setup(summary, { error: "Refresh failed" });
  await render(<DashboardScreen {...actions} />);
  expect(screen.getByText("Refresh failed")).toBeTruthy();
  expect(screen.getByText("Back yard")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(state.refresh).toHaveBeenCalledTimes(1);
});

it("draws a bar for each day so far, the heaviest tallest, with the rest of the week empty", async () => {
  const { actions } = setup();
  await render(<DashboardScreen {...actions} />);
  const height = (index: number) =>
    Object.assign(
      {},
      ...[
        screen.getByTestId(`day-bar-${index}`, { includeHiddenElements: true }).props.style,
      ].flat(),
    ).height;
  expect(height(1)).toBeGreaterThan(height(3));
  expect(height(0)).toBe(2);
  expect(screen.queryByTestId("day-bar-5", { includeHiddenElements: true })).toBeNull();
});
it("lists the latest planting in each recently active garden, each opening the planting", async () => {
  const { actions } = setup({
    ...summary,
    recentPlantings: [
      {
        id: "p-1",
        cropName: "Kale",
        variety: "Lacinato",
        bedName: "Bed B",
        gardenId: "g-1",
        gardenName: "School garden",
      },
      {
        id: "p-2",
        cropName: "Basil",
        variety: null,
        bedName: "Bed A",
        gardenId: "g-2",
        gardenName: "Back yard",
      },
    ],
  });
  await render(<DashboardScreen {...actions} />);
  expect(screen.getByText("Recent activity")).toBeTruthy();
  expect(screen.getByText("Kale (Lacinato)")).toBeTruthy();
  expect(screen.getByText("Bed B, School garden")).toBeTruthy();
  await fireEvent.press(
    screen.getByRole("button", { name: "Open Kale (Lacinato) in Bed B, School garden" }),
  );
  expect(actions.onOpenPlanting).toHaveBeenCalledWith("p-1");
  expect(actions.onOpenGarden).not.toHaveBeenCalled();
});
it("shows the newest garden until something is recorded", async () => {
  const { actions } = setup();
  await render(<DashboardScreen {...actions} />);
  expect(screen.queryByText("Recent activity")).toBeNull();
  expect(screen.getByText("Your newest garden")).toBeTruthy();
  expect(screen.getByText("3 active plantings")).toBeTruthy();
});
