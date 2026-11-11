import { act, fireEvent, render, screen, within } from "@testing-library/react-native";

import { ApiError } from "@/lib/api";

import * as api from "./api";
import { MembersScreen } from "./members-screen";
import type { Member, Role } from "./types";

jest.mock("./api");
const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));

const listMembers = jest.mocked(api.listMembers);
const listRoles = jest.mocked(api.listRoles);
const getOrganization = jest.mocked(api.getOrganization);
const transferOwnership = jest.mocked(api.transferOwnership);
const changeMemberRole = jest.mocked(api.changeMemberRole);
const removeMember = jest.mocked(api.removeMember);
const reinstateMember = jest.mocked(api.reinstateMember);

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

const maya = member({
  membershipId: "m-maya",
  userId: "u-maya",
  firstName: "Maya",
  lastName: "Lopez",
  roleId: "role-manager",
  roleName: "Manager",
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
    description: "Only view",
    membership: false,
    accessLevel: true,
    assignable: true,
  },
];

function page(items: Member[], nextCursor: string | null = null) {
  return { items, nextCursor };
}

async function showScreen() {
  await render(<MembersScreen organizationId="org-1" />);
  await screen.findByText("Sam Chen");
}

beforeEach(() => {
  jest.clearAllMocks();
  listMembers.mockResolvedValue(page([maya, member()]));
  listRoles.mockResolvedValue({ items: roles, nextCursor: null });
  getOrganization.mockResolvedValue({ isOwner: false } as never);
  changeMemberRole.mockResolvedValue({} as never);
  removeMember.mockResolvedValue(undefined);
  reinstateMember.mockResolvedValue({} as never);
});

describe("MembersScreen", () => {
  it("shows a loading message, then each member with their role", async () => {
    let finishLoading!: (loaded: ReturnType<typeof page>) => void;
    listMembers.mockReturnValue(new Promise((resolve) => (finishLoading = resolve)));

    await render(<MembersScreen organizationId="org-1" />);
    expect(screen.getByText("Loading members…")).toBeTruthy();
    await act(async () => finishLoading(page([maya, member()])));

    expect(screen.queryByText("Loading members…")).toBeNull();
    expect(screen.getByText("Maya Lopez")).toBeTruthy();
    expect(screen.getByText("Sam Chen")).toBeTruthy();
    expect(within(screen.getByTestId("member-m-maya")).getByText("Manager")).toBeTruthy();
    expect(within(screen.getByTestId("member-m-sam")).getByText("Member")).toBeTruthy();
    expect(listMembers).toHaveBeenCalledWith("org-1", { cursor: undefined, status: undefined });
  });

  it("marks people who have been invited but haven't joined", async () => {
    listMembers.mockResolvedValue(page([maya, member({ status: "invited" })]));

    await showScreen();

    expect(within(screen.getByTestId("member-m-sam")).getByText("Invited")).toBeTruthy();
  });

  it("gives the reason when the person isn't allowed to see members", async () => {
    listMembers.mockRejectedValue(
      new ApiError(403, "Only members who manage the organization can see its members."),
    );

    await render(<MembersScreen organizationId="org-1" />);

    expect(
      await screen.findByText("Only members who manage the organization can see its members."),
    ).toBeTruthy();
  });

  it("lets the person try again after a failure", async () => {
    listMembers.mockRejectedValueOnce(
      new ApiError(0, "Can't reach the server. Check your connection and try again."),
    );
    await render(<MembersScreen organizationId="org-1" />);
    await screen.findByText("Can't reach the server. Check your connection and try again.");

    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Sam Chen")).toBeTruthy();
    expect(listMembers).toHaveBeenCalledTimes(2);
  });

  it("changes a member's role, offering membership roles but not access levels", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Change role for Sam Chen" }));
    expect(await screen.findByRole("radio", { name: "Member" })).toBeChecked();
    expect(screen.queryByRole("radio", { name: "Viewer" })).toBeNull();
    await fireEvent.press(screen.getByRole("radio", { name: "Manager" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save role for Sam Chen" }));

    expect(changeMemberRole).toHaveBeenCalledWith("m-sam", "role-manager");
    await screen.findByText("Sam Chen");
    expect(listMembers).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("radio", { name: "Manager" })).toBeNull();
  });

  it("shows the server's reason on the member when a role change is refused", async () => {
    changeMemberRole.mockRejectedValue(
      new ApiError(409, "An organization needs at least one manager."),
    );
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Change role for Maya Lopez" }));
    await fireEvent.press(await screen.findByRole("radio", { name: "Member" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save role for Maya Lopez" }));

    expect(
      await within(screen.getByTestId("member-m-maya")).findByText(
        "An organization needs at least one manager.",
      ),
    ).toBeTruthy();
  });

  it("asks before removing a member, and can be cancelled", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Remove Sam Chen" }));

    expect(screen.getByText(/Remove Sam Chen\?/)).toBeTruthy();
    expect(removeMember).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Cancel removing Sam Chen" }));
    expect(screen.queryByText(/Remove Sam Chen\?/)).toBeNull();
    expect(removeMember).not.toHaveBeenCalled();
  });

  it("removes a member once confirmed, and refreshes the list", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Remove Sam Chen" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, remove Sam Chen" }));

    expect(removeMember).toHaveBeenCalledWith("m-sam");
    await screen.findByText("Sam Chen");
    expect(listMembers).toHaveBeenCalledTimes(2);
  });

  it("shows the server's reason on the member when a removal is refused", async () => {
    removeMember.mockRejectedValue(
      new ApiError(409, "An organization needs at least one manager."),
    );
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Remove Maya Lopez" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, remove Maya Lopez" }));

    expect(
      await within(screen.getByTestId("member-m-maya")).findByText(
        "An organization needs at least one manager.",
      ),
    ).toBeTruthy();
  });

  it("lists removed members on request, and reinstates one", async () => {
    const removed = member({ status: "removed" });
    listMembers.mockImplementation(async (_org, options) =>
      options?.status === "removed" ? page([removed]) : page([maya, member()]),
    );
    await showScreen();

    await fireEvent.press(screen.getByRole("radio", { name: "Removed" }));
    expect(await screen.findByRole("button", { name: "Reinstate Sam Chen" })).toBeTruthy();
    expect(screen.queryByText("Maya Lopez")).toBeNull();
    expect(listMembers).toHaveBeenLastCalledWith("org-1", { cursor: undefined, status: "removed" });
    await fireEvent.press(screen.getByRole("button", { name: "Reinstate Sam Chen" }));

    expect(reinstateMember).toHaveBeenCalledWith("m-sam");
  });

  it("shows the server's reason when a reinstatement is refused", async () => {
    listMembers.mockImplementation(async (_org, options) =>
      options?.status === "removed" ? page([member({ status: "removed" })]) : page([maya]),
    );
    reinstateMember.mockRejectedValue(
      new ApiError(409, "The organization has reached its member limit."),
    );
    await render(<MembersScreen organizationId="org-1" />);
    await fireEvent.press(await screen.findByRole("radio", { name: "Removed" }));

    await fireEvent.press(await screen.findByRole("button", { name: "Reinstate Sam Chen" }));

    expect(await screen.findByText("The organization has reached its member limit.")).toBeTruthy();
  });

  it("loads more members when there are more", async () => {
    listMembers.mockImplementation(async (_org, options) =>
      options?.cursor === "next-page"
        ? page([
            member({
              membershipId: "m-priya",
              userId: "u-priya",
              firstName: "Priya",
              lastName: "Nair",
            }),
          ])
        : page([maya, member()], "next-page"),
    );
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Show more members" }));

    expect(await screen.findByText("Priya Nair")).toBeTruthy();
    expect(screen.getByText("Sam Chen")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show more members" })).toBeNull();
  });

  it("goes to the invites for this organization", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Invite people" }));

    expect(mockPush).toHaveBeenCalledWith("/organizations/org-1/invites");
  });

  it("keeps the list on screen but says so when a refresh after a change fails", async () => {
    await showScreen();
    listMembers.mockRejectedValueOnce(
      new ApiError(0, "Can't reach the server. Check your connection and try again."),
    );

    await fireEvent.press(screen.getByRole("button", { name: "Remove Sam Chen" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, remove Sam Chen" }));

    expect(
      await screen.findByText("Can't reach the server. Check your connection and try again."),
    ).toBeTruthy();
    expect(screen.getByText("Sam Chen")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("Sam Chen");
    expect(
      screen.queryByText("Can't reach the server. Check your connection and try again."),
    ).toBeNull();
  });

  it("can't change anyone's role until the roles have loaded", async () => {
    let finishRoles!: (loaded: { items: Role[]; nextCursor: null }) => void;
    listRoles.mockReturnValue(new Promise((resolve) => (finishRoles = resolve)));

    await showScreen();
    expect(screen.getByRole("button", { name: "Change role for Sam Chen" })).toBeDisabled();
    await act(async () => finishRoles({ items: roles, nextCursor: null }));

    expect(screen.getByRole("button", { name: "Change role for Sam Chen" })).toBeEnabled();
  });
});

describe("MembersScreen and the owner", () => {
  it("marks the owner and offers no changes to people at or above the signed-in person", async () => {
    listMembers.mockResolvedValue(page([{ ...maya, isOwner: true, canChange: false }, member()]));
    await render(<MembersScreen organizationId="org-1" />);

    const owner = await screen.findByTestId(`member-${maya.membershipId}`);
    expect(within(owner).getByText("Owner")).toBeTruthy();
    expect(within(owner).queryByRole("button", { name: /Change role/ })).toBeNull();
    expect(within(owner).queryByRole("button", { name: /Remove/ })).toBeNull();
  });

  it("lets the owner hand the organization to a member, after confirming", async () => {
    getOrganization.mockResolvedValue({ isOwner: true } as never);
    transferOwnership.mockResolvedValue({} as never);
    await render(<MembersScreen organizationId="org-1" />);
    const sam = await screen.findByTestId("member-m-sam");

    await fireEvent.press(within(sam).getByRole("button", { name: "Make Sam Chen the owner" }));
    expect(transferOwnership).not.toHaveBeenCalled();
    await fireEvent.press(
      within(sam).getByRole("button", { name: "Yes, make Sam Chen the owner" }),
    );

    expect(transferOwnership).toHaveBeenCalledWith("org-1", "m-sam");
  });

  it("doesn't offer handing over to anyone but the owner", async () => {
    await render(<MembersScreen organizationId="org-1" />);
    await screen.findByTestId("member-m-sam");

    expect(screen.queryByRole("button", { name: "Make Sam Chen the owner" })).toBeNull();
  });
});
