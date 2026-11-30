import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { Share } from "react-native";

import { ApiError } from "@/lib/api";

import * as api from "./api";
import { InvitesScreen } from "./invites-screen";
import type { Invite, Role } from "./types";

jest.mock("./api");

const listInvites = jest.mocked(api.listInvites);
const listRoles = jest.mocked(api.listRoles);
const createInvite = jest.mocked(api.createInvite);
const revokeInvite = jest.mocked(api.revokeInvite);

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

function invite(overrides: Partial<Invite> = {}): Invite {
  return {
    id: "i-1",
    token: "ABCDEFGH23",
    roleId: "role-member",
    roleName: "Member",
    expiresAt: "2999-01-01T00:00:00.000Z",
    maxUses: 5,
    useCount: 2,
    revokedAt: null,
    createdAt: "2026-10-01T00:00:00.000Z",
    ...overrides,
  };
}

function page(items: Invite[], nextCursor: string | null = null) {
  return { items, nextCursor };
}

async function showScreen() {
  await render(<InvitesScreen organizationId="org-1" />);
  await screen.findByRole("button", { name: "Create invite" });
}

beforeEach(() => {
  jest.clearAllMocks();
  listInvites.mockResolvedValue(page([]));
  listRoles.mockResolvedValue({ items: roles, nextCursor: null });
  createInvite.mockResolvedValue({
    id: "i-new",
    token: "NEWCODE234",
    expiresAt: "2999-01-01T00:00:00.000Z",
    maxUses: null,
  });
  revokeInvite.mockResolvedValue(undefined);
  jest
    .spyOn(Share, "share")
    .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
});

describe("InvitesScreen: creating an invite", () => {
  it("offers membership roles and expiry choices, starting with Member and 7 days", async () => {
    await showScreen();

    expect(screen.getByRole("radio", { name: "Member" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Manager" })).not.toBeChecked();
    expect(screen.queryByRole("radio", { name: "Viewer" })).toBeNull();
    expect(screen.getByRole("radio", { name: "7 days" })).toBeChecked();
    for (const name of ["1 day", "30 days", "Never"]) {
      expect(screen.getByRole("radio", { name })).toBeTruthy();
    }
  });

  it("creates an invite with the default choices", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Create invite" }));

    expect(createInvite).toHaveBeenCalledWith("org-1", { roleId: "role-member", expiresIn: "7d" });
  });

  it("creates an invite with the chosen role, expiry, and number of uses", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("radio", { name: "Manager" }));
    await fireEvent.press(screen.getByRole("radio", { name: "30 days" }));
    await fireEvent.changeText(screen.getByLabelText("Uses allowed"), "5");
    await fireEvent.press(screen.getByRole("button", { name: "Create invite" }));

    expect(createInvite).toHaveBeenCalledWith("org-1", {
      roleId: "role-manager",
      expiresIn: "30d",
      maxUses: 5,
    });
  });

  it("explains a bad number of uses without calling the server", async () => {
    await showScreen();

    await fireEvent.changeText(screen.getByLabelText("Uses allowed"), "0");
    await fireEvent.press(screen.getByRole("button", { name: "Create invite" }));

    expect(screen.getByText("Use a whole number of 1 or more.")).toBeTruthy();
    expect(createInvite).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Uses allowed").props.value).toBe("0");
  });

  it("shows the new code so it can be copied, and refreshes the list", async () => {
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Create invite" }));

    expect(await screen.findByText("NEWCODE234")).toBeTruthy();
    expect(screen.getByText("Invite created")).toBeTruthy();
    expect(listInvites).toHaveBeenCalledTimes(2);
  });

  it("shares the new code", async () => {
    await showScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Create invite" }));
    await screen.findByText("NEWCODE234");

    await fireEvent.press(screen.getByRole("button", { name: "Share invite" }));

    expect(Share.share).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("NEWCODE234") }),
    );
  });

  it("shares a link and the code, for apps that don't make the link tappable", async () => {
    await showScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Create invite" }));
    await screen.findByText("NEWCODE234");

    await fireEvent.press(screen.getByRole("button", { name: "Share invite" }));

    const { message } = jest.mocked(Share.share).mock.calls[0]![0] as { message: string };
    expect(message).toContain("harvesttracker-d6ht://invites/NEWCODE234");
    expect(message).toContain("enter this code in the app: NEWCODE234");
  });

  it("shares an active invite from the list, but not a revoked one", async () => {
    listInvites.mockResolvedValue(
      page([
        invite({ id: "i-1", token: "ACTIVECODE" }),
        invite({ id: "i-2", token: "GONECODE23", revokedAt: "2026-10-02T00:00:00.000Z" }),
      ]),
    );
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Share invite ACTIVECODE" }));

    expect(Share.share).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("ACTIVECODE") }),
    );
    expect(screen.queryByRole("button", { name: "Share invite GONECODE23" })).toBeNull();
  });

  it("points to the code on screen when sharing isn't available", async () => {
    jest.mocked(Share.share).mockRejectedValue(new Error("Share is not supported"));
    await showScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Create invite" }));
    await screen.findByText("NEWCODE234");

    await fireEvent.press(screen.getByRole("button", { name: "Share invite" }));

    expect(
      await screen.findByText("Sharing isn't available here. Copy the code above instead."),
    ).toBeTruthy();
  });

  it("shows the server's reason when the invite is refused", async () => {
    createInvite.mockRejectedValue(
      new ApiError(403, "You can only give roles at or below your own."),
    );
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Create invite" }));

    expect(await screen.findByText("You can only give roles at or below your own.")).toBeTruthy();
    expect(screen.queryByText("Invite created")).toBeNull();
  });
});

describe("InvitesScreen: existing invites", () => {
  it("lists only working invites until the switch adds the expired and revoked ones", async () => {
    await showScreen();
    expect(listInvites).toHaveBeenCalledWith("org-1", { cursor: undefined, all: false });
    expect(screen.getByText("No working invites.")).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByRole("switch", { name: "Show expired and revoked" }));
    });

    expect(listInvites).toHaveBeenLastCalledWith("org-1", { cursor: undefined, all: true });
    expect(screen.getByText("No invites yet.")).toBeTruthy();
  });

  it("shows each invite's code, role, uses, and expiry", async () => {
    listInvites.mockResolvedValue(
      page([
        invite(),
        invite({ id: "i-2", token: "NEVEREXPIR", expiresAt: null, maxUses: null, useCount: 0 }),
      ]),
    );

    await showScreen();

    const first = screen.getByTestId("invite-i-1");
    expect(within(first).getByText("ABCDEFGH23")).toBeTruthy();
    expect(within(first).getByText("Member")).toBeTruthy();
    expect(within(first).getByText("Active")).toBeTruthy();
    expect(within(first).getByText("2 of 5 uses")).toBeTruthy();
    expect(within(first).getByText(/^Expires /)).toBeTruthy();
    const second = screen.getByTestId("invite-i-2");
    expect(within(second).getByText("0 uses so far")).toBeTruthy();
    expect(within(second).getByText("Never expires")).toBeTruthy();
  });

  it("says when an invite has been revoked or has expired, and offers no revoke for those", async () => {
    listInvites.mockResolvedValue(
      page([
        invite({ id: "i-revoked", token: "REVOKEDAAA", revokedAt: "2026-10-02T00:00:00.000Z" }),
        invite({ id: "i-expired", token: "EXPIREDAAA", expiresAt: "2020-01-01T00:00:00.000Z" }),
      ]),
    );

    await showScreen();

    expect(within(screen.getByTestId("invite-i-revoked")).getByText("Revoked")).toBeTruthy();
    expect(within(screen.getByTestId("invite-i-expired")).getByText("Expired")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Revoke / })).toBeNull();
  });

  it("asks before revoking an invite, then revokes it and refreshes the list", async () => {
    listInvites.mockResolvedValue(page([invite()]));
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Revoke invite ABCDEFGH23" }));
    expect(revokeInvite).not.toHaveBeenCalled();
    expect(screen.getByText(/Revoke invite ABCDEFGH23\?/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Yes, revoke ABCDEFGH23" }));

    expect(revokeInvite).toHaveBeenCalledWith("i-1");
    await screen.findByText("ABCDEFGH23");
    expect(listInvites).toHaveBeenCalledTimes(2);
  });

  it("can back out of revoking", async () => {
    listInvites.mockResolvedValue(page([invite()]));
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Revoke invite ABCDEFGH23" }));
    await fireEvent.press(screen.getByRole("button", { name: "Cancel revoking ABCDEFGH23" }));

    expect(revokeInvite).not.toHaveBeenCalled();
    expect(screen.queryByText(/Revoke invite ABCDEFGH23\?/)).toBeNull();
  });

  it("shows the server's reason when a revoke is refused", async () => {
    revokeInvite.mockRejectedValue(new ApiError(404, "Invite not found."));
    listInvites.mockResolvedValue(page([invite()]));
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Revoke invite ABCDEFGH23" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, revoke ABCDEFGH23" }));

    expect(
      await within(screen.getByTestId("invite-i-1")).findByText("Invite not found."),
    ).toBeTruthy();
  });

  it("loads more invites when there are more", async () => {
    listInvites.mockImplementation(async (_org, options) =>
      options?.cursor === "next"
        ? page([invite({ id: "i-older", token: "OLDERCODE2" })])
        : page([invite()], "next"),
    );
    await showScreen();

    await fireEvent.press(screen.getByRole("button", { name: "Show more invites" }));

    expect(await screen.findByText("OLDERCODE2")).toBeTruthy();
    expect(screen.getByText("ABCDEFGH23")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show more invites" })).toBeNull();
  });
});

describe("InvitesScreen: when things go wrong", () => {
  it("gives the reason when invites can't be loaded, and lets the person try again", async () => {
    listInvites.mockRejectedValueOnce(
      new ApiError(403, "Only members who manage the organization can manage its invites."),
    );
    await render(<InvitesScreen organizationId="org-1" />);

    expect(
      await screen.findByText("Only members who manage the organization can manage its invites."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Create invite" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("button", { name: "Create invite" })).toBeTruthy();
  });

  it("shows a loading message while it loads", async () => {
    let finish!: (loaded: ReturnType<typeof page>) => void;
    listInvites.mockReturnValue(new Promise((resolve) => (finish = resolve)));

    await render(<InvitesScreen organizationId="org-1" />);
    expect(screen.getByText("Loading invites…")).toBeTruthy();
    await act(async () => finish(page([])));

    expect(screen.queryByText("Loading invites…")).toBeNull();
  });

  it("keeps the form and list on screen but says so when a refresh after creating fails", async () => {
    await showScreen();
    listInvites.mockRejectedValueOnce(
      new ApiError(0, "Can't reach the server. Check your connection and try again."),
    );

    await fireEvent.press(screen.getByRole("button", { name: "Create invite" }));

    expect(await screen.findByText("NEWCODE234")).toBeTruthy();
    expect(
      await screen.findByText("Can't reach the server. Check your connection and try again."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Create invite" })).toBeTruthy();
  });
});
