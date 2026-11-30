import { render } from "@testing-library/react-native";

import EditActivityRoute from "@/app/activities/[activityId]/edit";
import ActivityRoute from "@/app/activities/[activityId]/index";
import ClassroomActivitiesRoute from "@/app/classrooms/[classroomId]/activities/index";
import NewActivityRoute from "@/app/classrooms/[classroomId]/activities/new";

import { ActivitiesScreen } from "./activities-screen";
import { ActivityScreen } from "./activity-screen";
import { EditActivityScreen } from "./edit-activity-screen";
import { NewActivityScreen } from "./new-activity-screen";

const mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  Stack: { Screen: () => null },
}));

// The screens have their own tests. Here they only record what the routes pass them.
jest.mock("./activities-screen", () => ({ ActivitiesScreen: jest.fn(() => null) }));
jest.mock("./new-activity-screen", () => ({ NewActivityScreen: jest.fn(() => null) }));
jest.mock("./activity-screen", () => ({ ActivityScreen: jest.fn(() => null) }));
jest.mock("./edit-activity-screen", () => ({ EditActivityScreen: jest.fn(() => null) }));

function lastProps(screenComponent: unknown) {
  const calls = jest.mocked(screenComponent as jest.Mock).mock.calls;
  return calls[calls.length - 1][0];
}

beforeEach(() => {
  jest.clearAllMocks();
  for (const key of Object.keys(mockParams)) delete mockParams[key];
});

it.each([
  ["list", ClassroomActivitiesRoute, ActivitiesScreen],
  ["new-activity", NewActivityRoute, NewActivityScreen],
])("passes the class to its activity %s screen", async (_name, Route, Screen) => {
  mockParams.classroomId = "c-1";

  await render(<Route />);

  expect(lastProps(Screen)).toEqual({ classroomId: "c-1" });
});

it.each([
  ["activity", ActivityRoute, ActivityScreen],
  ["edit", EditActivityRoute, EditActivityScreen],
])("passes the activity to its %s screen", async (_name, Route, Screen) => {
  mockParams.activityId = "a-1";

  await render(<Route />);

  expect(lastProps(Screen)).toEqual({ activityId: "a-1" });
});
