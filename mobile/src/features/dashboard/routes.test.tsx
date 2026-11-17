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
      community: { id: "org-17", name: "Garden Club", memberCount: 2, gardenCount: 1 },
      todayHarvests: [],
      weeklyYield: [],
    },
    loading: false,
    refreshing: false,
    error: null,
    now: new Date(),
    refresh: jest.fn(),
  });
});
it.each([
  ["Open Back yard", "/gardens/garden-42"],
  ["Open Garden Club community", "/organizations/org-17"],
  ["Open profile", "/profile"],
  ["View insights", "/statistics"],
])("navigates %s to %s", async (label, destination) => {
  await render(<HomeScreen />);
  await fireEvent.press(screen.getByRole("button", { name: label }));
  expect(router.push).toHaveBeenCalledTimes(1);
  expect(router.push).toHaveBeenCalledWith(destination);
});
it("navigates the first-garden action to creation", async () => {
  const state = jest.mocked(useDashboard).getMockImplementation()!();
  jest.mocked(useDashboard).mockReturnValue({
    ...state,
    data: { ...state.data!, gardenCount: 0, gardenSnapshot: null, community: null },
  });
  await render(<HomeScreen />);
  await fireEvent.press(screen.getByRole("button", { name: "Create a garden" }));
  expect(router.push).toHaveBeenCalledWith("/gardens/new");
});
