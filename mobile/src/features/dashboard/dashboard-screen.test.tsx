import { fireEvent, render, screen } from "@testing-library/react-native";
import DashboardScreen from "./dashboard-screen";
import { useDashboard } from "./useDashboard";
import type { DashboardSummary } from "./types";
jest.mock("./useDashboard", () => ({ useDashboard: jest.fn() }));
const summary: DashboardSummary = {
  profile: { firstName: "Maya", lastName: "Chen" },
  gardenCount: 2,
  gardenSnapshot: { id: "garden-42", name: "Back yard", plantCount: 3 },
  community: { id: "org-17", name: "Garden Club", memberCount: 4, gardenCount: 5 },
  todayHarvests: [],
  weeklyYield: [],
};
function setup(overrides: Partial<ReturnType<typeof useDashboard>> = {}) {
  const state = {
    data: summary,
    loading: false,
    refreshing: false,
    error: null,
    now: new Date(2026, 0, 15, 9),
    refresh: jest.fn(),
    ...overrides,
  };
  jest.mocked(useDashboard).mockReturnValue(state);
  const actions = {
    onCreateGarden: jest.fn(),
    onOpenGarden: jest.fn(),
    onOpenCommunity: jest.fn(),
    onOpenProfile: jest.fn(),
    onOpenInsights: jest.fn(),
  };
  return { state, actions };
}
beforeEach(() => jest.clearAllMocks());
it("shows loading before data arrives", async () => {
  const { actions } = setup({ data: null, loading: true });
  await render(<DashboardScreen {...actions} />);
  expect(screen.getByText(/Loading your dashboard/)).toBeTruthy();
  expect(screen.queryByText("Garden snapshot")).toBeNull();
});
it("offers retry when the initial request fails", async () => {
  const { state, actions } = setup({ data: null, error: "Unavailable" });
  await render(<DashboardScreen {...actions} />);
  expect(screen.getByText("Unavailable")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(state.refresh).toHaveBeenCalledTimes(1);
});
it("shows first-garden guidance and starts creation instead of resource cards", async () => {
  const { actions } = setup({
    data: { ...summary, gardenCount: 0, gardenSnapshot: null, community: null },
  });
  await render(<DashboardScreen {...actions} />);
  expect(screen.getByText("Start your first garden today")).toBeTruthy();
  expect(screen.queryByText("Garden snapshot")).toBeNull();
  expect(screen.queryByText("Garden Club")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Create a garden" }));
  expect(actions.onCreateGarden).toHaveBeenCalledTimes(1);
});
it("renders the profile, resource summaries and harvest placeholders", async () => {
  const { actions } = setup();
  await render(<DashboardScreen {...actions} />);
  for (const text of [
    "Good morning, Maya",
    "MC",
    "Back yard",
    "3 active plantings",
    "Garden Club",
    "4 members \u00b7 5 gardens",
    "No harvests logged today.",
    "No yield logged this week.",
  ])
    expect(screen.getByText(text)).toBeTruthy();
});
it("opens the displayed resources, profile and insights", async () => {
  const { actions } = setup();
  await render(<DashboardScreen {...actions} />);
  await fireEvent.press(screen.getByRole("button", { name: "Open Back yard" }));
  expect(actions.onOpenGarden).toHaveBeenCalledWith("garden-42");
  await fireEvent.press(screen.getByRole("button", { name: "Open Garden Club community" }));
  expect(actions.onOpenCommunity).toHaveBeenCalledWith("org-17");
  await fireEvent.press(screen.getByRole("button", { name: "Open profile" }));
  expect(actions.onOpenProfile).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole("button", { name: "View insights" }));
  expect(actions.onOpenInsights).toHaveBeenCalledTimes(1);
});
it("omits community actions when there is no qualifying membership", async () => {
  const { actions } = setup({ data: { ...summary, community: null } });
  await render(<DashboardScreen {...actions} />);
  expect(screen.getByText("Back yard")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /community/ })).toBeNull();
});
it("keeps existing resources visible after a refresh error and offers retry", async () => {
  const { actions, state } = setup({ error: "Refresh failed" });
  await render(<DashboardScreen {...actions} />);
  expect(screen.getByText("Refresh failed")).toBeTruthy();
  expect(screen.getByText("Back yard")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Retry" }));
  expect(state.refresh).toHaveBeenCalledTimes(1);
});
