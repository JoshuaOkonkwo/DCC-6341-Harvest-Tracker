import { fireEvent, render, screen, within } from "@testing-library/react-native";

import * as organizationApi from "@/features/organizations/api";
import type { Member, Role } from "@/features/organizations/types";
import { ApiError } from "@/lib/api";

import * as gardenApi from "./api";
import { GardenAccessScreen } from "./garden-access-screen";
import type { GardenOverride } from "./types";

jest.mock("./api");
jest.mock("@/features/organizations/api");

const listGardenOverrides = jest.mocked(gardenApi.listGardenOverrides);
const setGardenOverride = jest.mocked(gardenApi.setGardenOverride);
const removeGardenOverride = jest.mocked(gardenApi.removeGardenOverride);
const listMembers = jest.mocked(organizationApi.listMembers);
const listRoles = jest.mocked(organizationApi.listRoles);

function member(overrides: Partial<Member> = {}): Member {
  return {
    membershipId: "m-sam",
    userId: "u-sam",
    firstName: "Sam",
    lastName: "Chen",
    roleId: "role-member",
    roleName: "Member",
    status: "active",
    joinedAt: "2026-10-01T00:00:00.000Z",
    ...overrides,
  };
}

const priya = member({
  membershipId: "m-priya",
  userId: "u-priya",
  firstName: "Priya",
  lastName: "Nair",
});

const roles: Role[] = [
  { id: "role-manager", name: "Manager", description: "Full control", kind: "membership" },
  { id: "role-member", name: "Member", description: "Can view", kind: "membership" },
  { id: "role-viewer", name: "Viewer", description: "Can only view", kind: "access" },
  { id: "role-contributor", name: "Contributor", description: "Can record", kind: "access" },
];

function override(overrides: Partial<GardenOverride> = {}): GardenOverride {
  return {
    membershipId: "m-priya",
    userId: "u-priya",
    firstName: "Priya",
    lastName: "Nair",
    roleId: "role-viewer",
    roleName: "Viewer",
    createdAt: "2026-10-02T00:00:00.000Z",
    ...overrides,
  };
}

async function showScreen() {
  await render(<GardenAccessScreen gardenId="g-1" organizationId="org-1" />);
  await screen.findByRole("button", { name: "Save access" });
}

beforeEach(() => {
  jest.clearAllMocks();
  listGardenOverrides.mockResolvedValue({ items: [override()], nextCursor: null });
  listMembers.mockResolvedValue({ items: [member(), priya], nextCursor: null });
  listRoles.mockResolvedValue({ items: roles, nextCursor: null });
  setGardenOverride.mockResolvedValue(override());
  removeGardenOverride.mockResolvedValue(undefined);
});

describe("GardenAccessScreen", () => {
  it("explains the idea and lists who has a different access level on this garden", async () => {
    await showScreen();

    expect(
      screen.getByText(/everyone uses their role in the organization on this garden/i),
    ).toBeTruthy();
    const row = screen.getByTestId("override-m-priya");
    expect(within(row).getByText("Priya Nair")).toBeTruthy();
    expect(within(row).getByText("Viewer")).toBeTruthy();
  });

  it("says so when no one has a different access level", async () => {
    listGardenOverrides.mockResolvedValue({ items: [], nextCursor: null });

    await showScreen();

    expect(screen.getByText("No one has different access here yet.")).toBeTruthy();
  });

  it("offers active members and the garden access levels only", async () => {
    listMembers.mockResolvedValue({
      items: [
        member(),
        priya,
        member({ membershipId: "m-ira", firstName: "Ira", lastName: "Invited", status: "invited" }),
      ],
      nextCursor: null,
    });

    await showScreen();

    expect(screen.getByRole("radio", { name: "Sam Chen" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Priya Nair" })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Ira Invited" })).toBeNull();
    expect(screen.getByRole("radio", { name: "Viewer" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Contributor" })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Manager" })).toBeNull();
  });

  it("can't save until a member and an access level are chosen", async () => {
    await showScreen();

    expect(screen.getByRole("button", { name: "Save access" })).toBeDisabled();
    await fireEvent.press(screen.getByRole("radio", { name: "Sam Chen" }));
    expect(screen.getByRole("button", { name: "Save access" })).toBeDisabled();
    await fireEvent.press(screen.getByRole("radio", { name: "Contributor" }));
    expect(screen.getByRole("button", { name: "Save access" })).toBeEnabled();
  });

  it("gives a member an access level on this garden, and refreshes the list", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("radio", { name: "Sam Chen" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Contributor" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save access" }));

    expect(setGardenOverride).toHaveBeenCalledWith("g-1", "m-sam", "role-contributor");
    await screen.findByTestId("override-m-priya");
    expect(listGardenOverrides).toHaveBeenCalledTimes(2);
  });

  it("starts from a member's current access level when they already have one", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("radio", { name: "Priya Nair" }));

    expect(screen.getByRole("radio", { name: "Viewer" })).toBeChecked();
  });

  it("shows the server's reason when saving is refused", async () => {
    setGardenOverride.mockRejectedValue(new ApiError(404, "Member not found."));
    await showScreen();

    await fireEvent.press(screen.getByRole("radio", { name: "Sam Chen" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Contributor" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save access" }));

    expect(await screen.findByText("Member not found.")).toBeTruthy();
  });

  it("puts a member back on their organization role, and refreshes the list", async () => {
    await showScreen();

    await fireEvent.press(
      screen.getByRole("button", { name: "Use organization role for Priya Nair" }),
    );

    expect(removeGardenOverride).toHaveBeenCalledWith("g-1", "m-priya");
    await screen.findByTestId("override-m-priya");
    expect(listGardenOverrides).toHaveBeenCalledTimes(2);
  });

  it("shows the server's reason on the member when that is refused", async () => {
    removeGardenOverride.mockRejectedValue(new ApiError(404, "Override not found."));
    await showScreen();

    await fireEvent.press(
      screen.getByRole("button", { name: "Use organization role for Priya Nair" }),
    );

    expect(
      await within(screen.getByTestId("override-m-priya")).findByText("Override not found."),
    ).toBeTruthy();
  });

  it("gives the reason when the garden's access can't be loaded, and lets the person try again", async () => {
    listGardenOverrides.mockRejectedValueOnce(
      new ApiError(403, "Only members who manage permissions can change who can access a garden."),
    );
    await render(<GardenAccessScreen gardenId="g-1" organizationId="org-1" />);

    expect(
      await screen.findByText(
        "Only members who manage permissions can change who can access a garden.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save access" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("button", { name: "Save access" })).toBeTruthy();
  });

  it("still shows who has different access when the members can't be loaded", async () => {
    listMembers.mockRejectedValue(
      new ApiError(403, "Only members who manage the organization can see its members."),
    );

    await render(<GardenAccessScreen gardenId="g-1" organizationId="org-1" />);

    expect(await screen.findByTestId("override-m-priya")).toBeTruthy();
    expect(
      screen.getByText(
        "Members couldn't be loaded. Only members who manage the organization can see its members.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save access" })).toBeDisabled();
  });

  it("doesn't carry one member's access level over to the next member", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("radio", { name: "Priya Nair" }));
    expect(screen.getByRole("radio", { name: "Viewer" })).toBeChecked();
    await fireEvent.press(screen.getByRole("radio", { name: "Sam Chen" }));

    expect(screen.getByRole("radio", { name: "Viewer" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Contributor" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Save access" })).toBeDisabled();
  });

  it("keeps the list on screen but says so when a refresh after a change fails", async () => {
    await showScreen();
    listGardenOverrides.mockRejectedValueOnce(
      new ApiError(0, "Can't reach the server. Check your connection and try again."),
    );

    await fireEvent.press(
      screen.getByRole("button", { name: "Use organization role for Priya Nair" }),
    );

    expect(
      await screen.findByText("Can't reach the server. Check your connection and try again."),
    ).toBeTruthy();
    expect(screen.getByTestId("override-m-priya")).toBeTruthy();
  });
});
