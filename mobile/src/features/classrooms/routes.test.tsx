import { render } from "@testing-library/react-native";

import AddEducatorsRoute from "@/app/classrooms/[classroomId]/add-educators";
import AddClassroomGardensRoute from "@/app/classrooms/[classroomId]/add-gardens";
import AddStudentsRoute from "@/app/classrooms/[classroomId]/add-students";
import ClassroomGardensRoute from "@/app/classrooms/[classroomId]/gardens";
import ClassroomRoute from "@/app/classrooms/[classroomId]/index";
import ClassroomInvitesRoute from "@/app/classrooms/[classroomId]/invites";
import ClassroomPeopleRoute from "@/app/classrooms/[classroomId]/people";
import ClassroomSettingsRoute from "@/app/classrooms/[classroomId]/settings";
import NewClassroomRoute from "@/app/organizations/[organizationId]/classrooms/new";

import { AddGardensScreen } from "./add-gardens-screen";
import { AddMembersScreen } from "./add-members-screen";
import { ClassroomGardensScreen } from "./classroom-gardens-screen";
import { ClassroomInvitesScreen } from "./classroom-invites-screen";
import { ClassroomScreen } from "./classroom-screen";
import { ClassroomSettingsScreen } from "./classroom-settings-screen";
import { NewClassroomScreen } from "./new-classroom-screen";
import { PeopleScreen } from "./people-screen";

const mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  Stack: { Screen: () => null },
}));

// The screens have their own tests. Here they only record what the routes pass them.
jest.mock("./new-classroom-screen", () => ({ NewClassroomScreen: jest.fn(() => null) }));
jest.mock("./classroom-screen", () => ({ ClassroomScreen: jest.fn(() => null) }));
jest.mock("./people-screen", () => ({ PeopleScreen: jest.fn(() => null) }));
jest.mock("./add-members-screen", () => ({ AddMembersScreen: jest.fn(() => null) }));
jest.mock("./classroom-gardens-screen", () => ({ ClassroomGardensScreen: jest.fn(() => null) }));
jest.mock("./add-gardens-screen", () => ({ AddGardensScreen: jest.fn(() => null) }));
jest.mock("./classroom-settings-screen", () => ({ ClassroomSettingsScreen: jest.fn(() => null) }));
jest.mock("./classroom-invites-screen", () => ({ ClassroomInvitesScreen: jest.fn(() => null) }));

function lastProps(screenComponent: unknown) {
  const calls = jest.mocked(screenComponent as jest.Mock).mock.calls;
  return calls[calls.length - 1][0];
}

beforeEach(() => {
  jest.clearAllMocks();
  for (const key of Object.keys(mockParams)) delete mockParams[key];
});

it("passes the organization to the new-class screen", async () => {
  mockParams.organizationId = "o-1";

  await render(<NewClassroomRoute />);

  expect(lastProps(NewClassroomScreen)).toEqual({ organizationId: "o-1" });
});

it.each([
  ["class", ClassroomRoute, ClassroomScreen],
  ["people", ClassroomPeopleRoute, PeopleScreen],
  ["gardens", ClassroomGardensRoute, ClassroomGardensScreen],
  ["add gardens", AddClassroomGardensRoute, AddGardensScreen],
  ["settings", ClassroomSettingsRoute, ClassroomSettingsScreen],
  ["invites", ClassroomInvitesRoute, ClassroomInvitesScreen],
])("passes the class to its %s screen", async (_name, Route, Screen) => {
  mockParams.classroomId = "c-1";

  await render(<Route />);

  expect(lastProps(Screen)).toEqual({ classroomId: "c-1" });
});

it.each([
  [AddStudentsRoute, "student"],
  [AddEducatorsRoute, "educator"],
])("asks the add screen for the right kind of member", async (Route, role) => {
  mockParams.classroomId = "c-1";

  await render(<Route />);

  expect(lastProps(AddMembersScreen)).toEqual({ classroomId: "c-1", role });
});
