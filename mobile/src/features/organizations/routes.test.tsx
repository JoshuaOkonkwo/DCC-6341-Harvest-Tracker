import { render, screen } from "@testing-library/react-native";

import GardenAccessRoute from "@/app/gardens/[gardenId]/access";
import OrganizationDetailsRoute from "@/app/organizations/[organizationId]/details";
import OrganizationRoute from "@/app/organizations/[organizationId]/index";
import InvitesRoute from "@/app/organizations/[organizationId]/invites";
import MembersRoute from "@/app/organizations/[organizationId]/members";
import OrganizationSettingsRoute from "@/app/organizations/[organizationId]/settings";
import InviteRoute from "@/app/invites/[token]";
import JoinOrganizationRoute from "@/app/organizations/join";
import NewOrganizationRoute from "@/app/organizations/new";
import { RequiresSignIn } from "@/features/auth/requires-sign-in";
import OrganizationsTab from "@/app/(tabs)/organizations";
import { GardenAccessScreen } from "@/features/gardens/garden-access-screen";

import { InviteScreen } from "./invite-screen";
import { InvitesScreen } from "./invites-screen";
import { JoinOrganizationScreen } from "./join-organization-screen";
import { MembersScreen } from "./members-screen";
import { NewOrganizationScreen } from "./new-organization-screen";
import { OrganizationDetailsScreen } from "./organization-details-screen";
import { OrganizationScreen } from "./organization-screen";
import { OrganizationSettingsScreen } from "./organization-settings-screen";
import { OrganizationsScreen } from "./organizations-screen";

const mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  Stack: { Screen: () => null },
}));

// The screens have their own tests. Here they only record what the routes pass them.
jest.mock("@/features/auth/requires-sign-in", () => ({
  RequiresSignIn: jest.fn(({ children }) => children),
}));
jest.mock("./invite-screen", () => ({ InviteScreen: jest.fn(() => null) }));
jest.mock("./join-organization-screen", () => ({ JoinOrganizationScreen: jest.fn(() => null) }));
jest.mock("./members-screen", () => ({ MembersScreen: jest.fn(() => null) }));
jest.mock("./invites-screen", () => ({ InvitesScreen: jest.fn(() => null) }));
jest.mock("./organizations-screen", () => ({ OrganizationsScreen: jest.fn(() => null) }));
jest.mock("./new-organization-screen", () => ({ NewOrganizationScreen: jest.fn(() => null) }));
jest.mock("./organization-screen", () => ({ OrganizationScreen: jest.fn(() => null) }));
jest.mock("./organization-details-screen", () => ({
  OrganizationDetailsScreen: jest.fn(() => null),
}));
jest.mock("./organization-settings-screen", () => ({
  OrganizationSettingsScreen: jest.fn(() => null),
}));
jest.mock("@/features/gardens/garden-access-screen", () => ({
  GardenAccessScreen: jest.fn(() => null),
}));

function lastProps(screenComponent: unknown) {
  const calls = jest.mocked(screenComponent as jest.Mock).mock.calls;
  return calls[calls.length - 1][0];
}

beforeEach(() => {
  jest.clearAllMocks();
  for (const key of Object.keys(mockParams)) delete mockParams[key];
});

describe("routes", () => {
  it("shows the person's organizations on the Organizations tab", async () => {
    await render(<OrganizationsTab />);

    expect(OrganizationsScreen).toHaveBeenCalled();
  });

  it("creates an organization at /organizations/new", async () => {
    await render(<NewOrganizationRoute />);

    expect(NewOrganizationScreen).toHaveBeenCalled();
  });

  it("joins with a code at /organizations/join", async () => {
    await render(<JoinOrganizationRoute />);

    expect(JoinOrganizationScreen).toHaveBeenCalled();
  });

  it("opens the invite in a shared link, once signed in", async () => {
    mockParams.token = "ABCDEFGH23";

    await render(<InviteRoute />);

    expect(lastProps(InviteScreen)).toEqual({ token: "ABCDEFGH23" });
    expect(lastProps(RequiresSignIn).destination).toBe("/invites/ABCDEFGH23");
  });

  it("shows an organization at /organizations/:organizationId", async () => {
    mockParams.organizationId = "org-9";

    await render(<OrganizationRoute />);

    expect(lastProps(OrganizationScreen)).toEqual({ organizationId: "org-9" });
  });

  it("shows an organization's details at /organizations/:organizationId/details", async () => {
    mockParams.organizationId = "org-9";

    await render(<OrganizationDetailsRoute />);

    expect(lastProps(OrganizationDetailsScreen)).toEqual({ organizationId: "org-9" });
  });

  it("shows an organization's settings at /organizations/:organizationId/settings", async () => {
    mockParams.organizationId = "org-9";

    await render(<OrganizationSettingsRoute />);

    expect(lastProps(OrganizationSettingsScreen)).toEqual({ organizationId: "org-9" });
  });

  it("shows an organization's members at /organizations/:organizationId/members", async () => {
    mockParams.organizationId = "org-9";

    await render(<MembersRoute />);

    expect(lastProps(MembersScreen)).toEqual({ organizationId: "org-9" });
  });

  it("shows an organization's invites at /organizations/:organizationId/invites", async () => {
    mockParams.organizationId = "org-9";

    await render(<InvitesRoute />);

    expect(lastProps(InvitesScreen)).toEqual({ organizationId: "org-9" });
  });

  it("shows a garden's access at /gardens/:gardenId/access, given its organization", async () => {
    mockParams.gardenId = "g-4";
    mockParams.organizationId = "org-9";

    await render(<GardenAccessRoute />);

    expect(lastProps(GardenAccessScreen)).toEqual({ gardenId: "g-4", organizationId: "org-9" });
  });

  it("asks for the organization when a garden's access is opened without one", async () => {
    mockParams.gardenId = "g-4";

    await render(<GardenAccessRoute />);

    expect(screen.getByText("Open this page from the garden's organization.")).toBeTruthy();
    expect(GardenAccessScreen).not.toHaveBeenCalled();
  });
});
