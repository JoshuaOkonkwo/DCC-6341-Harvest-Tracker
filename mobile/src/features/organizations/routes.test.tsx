import { render, screen } from "@testing-library/react-native";

import GardenAccessRoute from "@/app/gardens/[gardenId]/access";
import InvitesRoute from "@/app/organizations/[organizationId]/invites";
import MembersRoute from "@/app/organizations/[organizationId]/members";
import { GardenAccessScreen } from "@/features/gardens/garden-access-screen";

import { InvitesScreen } from "./invites-screen";
import { MembersScreen } from "./members-screen";

const mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  Stack: { Screen: () => null },
}));

// The screens have their own tests. Here they only record what the routes pass them.
jest.mock("./members-screen", () => ({ MembersScreen: jest.fn(() => null) }));
jest.mock("./invites-screen", () => ({ InvitesScreen: jest.fn(() => null) }));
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
