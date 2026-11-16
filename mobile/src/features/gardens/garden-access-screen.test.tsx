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
const listGardenRoleAccess = jest.mocked(gardenApi.listGardenRoleAccess);
const setGardenRoleAccess = jest.mocked(gardenApi.setGardenRoleAccess);
const removeGardenRoleAccess = jest.mocked(gardenApi.removeGardenRoleAccess);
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
    isOwner: false,
    canChange: true,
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
  {
    id: "role-manager",
    name: "Manager",
    description: "Full control",
    membership: true,
    accessLevel: false,
    assignable: true,
  },
  {
    id: "role-member",
    name: "Member",
    description: "Can view",
    membership: true,
    accessLevel: false,
    assignable: true,
  },
  {
    id: "role-viewer",
    name: "Viewer",
    description: "Can only view",
    membership: false,
    accessLevel: true,
    assignable: true,
  },
  {
    id: "role-contributor",
    name: "Contributor",
    description: "Can record",
    membership: false,
    accessLevel: true,
    assignable: true,
  },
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
  listGardenRoleAccess.mockResolvedValue({ items: [], nextCursor: null });
  setGardenOverride.mockResolvedValue(override());
  removeGardenOverride.mockResolvedValue(undefined);
});

describe("GardenAccessScreen", () => {
  it("explains the idea and lists who has a different access level on this garden", async () => {
    await showScreen();

    expect(screen.getByText(/everyone gets their role.s access on this garden/i)).toBeTruthy();
    const row = screen.getByTestId("override-m-priya");
    expect(within(row).getByText("Priya Nair")).toBeTruthy();
    expect(within(row).getByText("Viewer")).toBeTruthy();
  });

  it("shows a member with no access as such", async () => {
    listGardenOverrides.mockResolvedValue({
      items: [
        {
          membershipId: "m-priya",
          userId: "u-priya",
          firstName: "Priya",
          lastName: "Nair",
          roleId: null,
          roleName: null,
          createdAt: "2026-11-01T00:00:00.000Z",
        },
      ],
      nextCursor: null,
    });

    await showScreen();

    expect(within(screen.getByTestId("override-m-priya")).getByText("No access")).toBeTruthy();
  });

  it("says so when no one has a different access level", async () => {
    listGardenOverrides.mockResolvedValue({ items: [], nextCursor: null });

    await showScreen();

    expect(screen.getByText("No one has their own access here yet.")).toBeTruthy();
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

  it("can take the garden away from one member", async () => {
    await showScreen();
    const form = screen.getByTestId("own-access-form");

    await fireEvent.press(within(form).getByRole("radio", { name: "Sam Chen" }));
    await fireEvent.press(within(form).getByRole("radio", { name: "No access" }));
    await fireEvent.press(within(form).getByRole("button", { name: "Save access" }));

    expect(setGardenOverride).toHaveBeenCalledWith("g-1", "m-sam", null);
  });

  it("can clear a choice before saving", async () => {
    await showScreen();
    const form = screen.getByTestId("own-access-form");

    await fireEvent.press(within(form).getByRole("radio", { name: "Sam Chen" }));
    await fireEvent.press(within(form).getByRole("radio", { name: "Contributor" }));
    await fireEvent.press(within(form).getByRole("button", { name: "Clear" }));

    expect(within(form).getByRole("radio", { name: "Sam Chen" })).not.toBeChecked();
    expect(within(form).getByRole("button", { name: "Save access" })).toBeDisabled();
    expect(within(form).queryByRole("button", { name: "Clear" })).toBeNull();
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
      screen.getByRole("button", { name: "Use the role default for Priya Nair" }),
    );

    expect(removeGardenOverride).toHaveBeenCalledWith("g-1", "m-priya");
    await screen.findByTestId("override-m-priya");
    expect(listGardenOverrides).toHaveBeenCalledTimes(2);
  });

  it("shows the server's reason on the member when that is refused", async () => {
    removeGardenOverride.mockRejectedValue(new ApiError(404, "Override not found."));
    await showScreen();

    await fireEvent.press(
      screen.getByRole("button", { name: "Use the role default for Priya Nair" }),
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
      screen.getByRole("button", { name: "Use the role default for Priya Nair" }),
    );

    expect(
      await screen.findByText("Can't reach the server. Check your connection and try again."),
    ).toBeTruthy();
    expect(screen.getByTestId("override-m-priya")).toBeTruthy();
  });
});

describe("GardenAccessScreen by role", () => {
  const roleAccess = [
    { roleId: "role-manager", roleName: "Manager", override: null, canChange: false },
    {
      roleId: "role-member",
      roleName: "Member",
      override: { accessRoleId: null, accessRoleName: null },
      canChange: true,
    },
  ];

  beforeEach(() => {
    listGardenRoleAccess.mockResolvedValue({ items: roleAccess, nextCursor: null });
    setGardenRoleAccess.mockResolvedValue(roleAccess[1]!);
    removeGardenRoleAccess.mockResolvedValue(undefined);
  });

  it("shows what each role gets here, and only lets roles below be changed", async () => {
    await render(<GardenAccessScreen gardenId="g-1" organizationId="org-1" />);

    const managers = await screen.findByTestId("role-access-role-manager");
    expect(within(managers).getByText("Same as their role")).toBeTruthy();
    expect(within(managers).getByText("Only someone above this role can change it.")).toBeTruthy();
    const members = screen.getByTestId("role-access-role-member");
    expect(within(members).getAllByText("No access").length).toBeGreaterThan(0);
  });

  it("gives a role an access level, takes access away, or puts it back", async () => {
    await render(<GardenAccessScreen gardenId="g-1" organizationId="org-1" />);
    const members = await screen.findByTestId("role-access-role-member");

    await fireEvent.press(within(members).getByRole("radio", { name: "Viewer" }));
    expect(setGardenRoleAccess).toHaveBeenCalledWith("g-1", "role-member", "role-viewer");

    await fireEvent.press(within(members).getByRole("radio", { name: "Same as their role" }));
    expect(removeGardenRoleAccess).toHaveBeenCalledWith("g-1", "role-member");
  });

  it("shows the server's reason on the role when a change is refused", async () => {
    setGardenRoleAccess.mockRejectedValue(
      new ApiError(403, "You can only change access for people and roles below yours."),
    );
    await render(<GardenAccessScreen gardenId="g-1" organizationId="org-1" />);
    const members = await screen.findByTestId("role-access-role-member");

    await fireEvent.press(within(members).getByRole("radio", { name: "Contributor" }));

    expect(
      await within(members).findByText(
        "You can only change access for people and roles below yours.",
      ),
    ).toBeTruthy();
  });

  it("only offers people below the signed-in person for their own access", async () => {
    listMembers.mockResolvedValue({
      items: [member(), { ...priya, canChange: false }],
      nextCursor: null,
    });
    await render(<GardenAccessScreen gardenId="g-1" organizationId="org-1" />);
    await screen.findByText("People with their own access");

    expect(screen.queryByRole("radio", { name: "Sam Chen" })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Priya Nair" })).toBeNull();
  });
});
