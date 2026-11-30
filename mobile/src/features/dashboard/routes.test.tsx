import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import HomeScreen from "@/app/(tabs)/home";
import { useDashboard } from "./useDashboard";
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("./useDashboard", () => ({ useDashboard: jest.fn() }));
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useDashboard).mockReturnValue({
    data: {
      profile: { firstName: "Maya", lastName: "Chen" },
      gardenCount: 1,
      gardenSnapshot: { id: "garden-42", name: "Back yard", plantCount: 1 },
      latestHarvest: {
        id: "harvest-5",
        plantingId: "planting-8",
        cropName: "Basil",
        variety: null,
        quantity: 1,
        unit: "kg",
        harvestedOn: "2026-01-14",
        gardenName: "Back yard",
        bedName: "Bed A",
      },
      weeklyYield: [{ quantity: 1, unit: "kg" }],
      dailyYield: [],
      recentPlantings: [],
      organizationCount: 2,
      community: {
        id: "org-17",
        name: "Garden Club",
        logoUrl: null,
        roleName: "Viewer",
        isOwner: false,
        memberCount: 2,
        workGardenCount: 0,
        viewOnlyGardenCount: 1,
        lastActivity: null,
      },
    },
    loading: false,
    refreshing: false,
    error: null,
    now: new Date(2026, 0, 15, 9),
    refresh: jest.fn(),
  });
});
it.each([
  ["Open Back yard", "/gardens/garden-42"],
  ["Open Garden Club", "/organizations/org-17"],
  ["See all 2 organizations", "/organizations"],
])("navigates %s to %s", async (label, destination) => {
  await render(<HomeScreen />);
  await fireEvent.press(screen.getByRole("button", { name: label }));
  expect(router.push).toHaveBeenCalledTimes(1);
  expect(router.push).toHaveBeenCalledWith(destination);
});
it("opens the latest harvest's planting", async () => {
  await render(<HomeScreen />);
  await fireEvent.press(screen.getByRole("button", { name: /^Latest harvest/ }));
  expect(router.push).toHaveBeenCalledWith("/plantings/planting-8");
});
it("opens Statistics on this week, as a new request each time", async () => {
  await render(<HomeScreen />);
  await fireEvent.press(screen.getByRole("button", { name: /yield/ }));
  expect(router.push).toHaveBeenCalledWith({
    pathname: "/statistics",
    params: { from: "2026-01-11", to: "2026-01-15", at: expect.any(String) },
  });
});
it("navigates the first-garden action to creation", async () => {
  const state = jest.mocked(useDashboard).getMockImplementation()!();
  jest.mocked(useDashboard).mockReturnValue({
    ...state,
    data: {
      ...state.data!,
      gardenCount: 0,
      gardenSnapshot: null,
      latestHarvest: null,
      weeklyYield: [],
      dailyYield: [],
      recentPlantings: [],
      organizationCount: 0,
      community: null,
    },
  });
  await render(<HomeScreen />);
  await fireEvent.press(screen.getByRole("button", { name: "Create a garden" }));
  expect(router.push).toHaveBeenCalledWith("/gardens/new");
});
