import { act, fireEvent, render, screen, within } from "@testing-library/react-native";

import * as classroomsApi from "@/features/classrooms/api";
import * as gardensApi from "@/features/gardens/api";
import type { GardenListItem } from "@/features/gardens/types";
import { takeFlash } from "@/hooks/use-flash";
import { ApiError } from "@/lib/api";

import * as api from "./api";
import { OrganizationDetailsScreen } from "./organization-details-screen";
import { OrganizationScreen } from "./organization-screen";
import type { OrganizationView } from "./types";

jest.mock("./api");
jest.mock("@/features/gardens/api");
jest.mock("@/features/classrooms/api");
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockDismissTo = jest.fn();
let mockCanGoBack = true;
let runFocusEffect: () => void;
jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    back: mockBack,
    dismissTo: mockDismissTo,
    canGoBack: () => mockCanGoBack,
  }),
  useFocusEffect: (effect: () => void) => {
    runFocusEffect = effect;
  },
}));

const getOrganization = jest.mocked(api.getOrganization);
const listGardens = jest.mocked(gardensApi.listGardens);
const leaveOrganization = jest.mocked(api.leaveOrganization);

function view(overrides: Partial<OrganizationView> = {}): OrganizationView {
  return {
    id: "o-1",
    name: "Maple Community Garden Club",
    description: "Saturdays at the lot",
    organizationType: "standard",
    isPublic: false,
    memberLimit: 25,
    ownerUserId: "u-1",
    createdByUserId: "u-1",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    memberCount: 3,
    isOwner: false,
    role: { id: "r-manager", name: "Manager" },
    capabilities: [
      "create_garden",
      "manage_members",
      "manage_organization",
      "manage_permissions",
      "view",
    ],
    ...overrides,
  };
}

const member = {
  role: { id: "r-member", name: "Member" },
  capabilities: ["view"],
};

function garden(overrides: Partial<GardenListItem> = {}): GardenListItem {
  return {
    id: "g-1",
    name: "North plot",
    description: "By the gate",
    ownerUserId: null,
    organizationId: "o-1",
    isPublic: false,
    color: null,
    createdByUserId: "u-1",
    createdAt: "2026-10-02T00:00:00.000Z",
    updatedAt: "2026-10-02T00:00:00.000Z",
    capabilities: ["view"],

    organizationName: "Maple Community Garden Club",
    bedCount: 0,
    currentPlantingCount: 0,
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCanGoBack = true;
  listGardens.mockResolvedValue({ items: [garden()], nextCursor: null });
});

describe("OrganizationScreen", () => {
  it("shows the organization's name, kind, size, role, and description", async () => {
    getOrganization.mockResolvedValue(view());
    await render(<OrganizationScreen organizationId="o-1" />);

    expect(await screen.findByRole("header", { name: "Maple Community Garden Club" })).toBeTruthy();
    expect(screen.getByText("Standard, 3 of 25 members")).toBeTruthy();
    expect(screen.getByText("You: Manager")).toBeTruthy();
    expect(screen.getByText("Saturdays at the lot")).toBeTruthy();
    // The thumbnail's initials are decoration (the name is written beside them), so they're hidden
    // from screen readers.
    expect(screen.getByText("MC", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText("MC")).toBeNull();
    expect(getOrganization).toHaveBeenCalledWith("o-1");
  });

  it("lists only this organization's gardens, and opens one", async () => {
    getOrganization.mockResolvedValue(view());
    await render(<OrganizationScreen organizationId="o-1" />);

    await fireEvent.press(await screen.findByRole("button", { name: "Open North plot" }));

    expect(listGardens).toHaveBeenCalledWith({ cursor: undefined, organizationId: "o-1" });
    expect(mockPush).toHaveBeenCalledWith("/gardens/g-1");
  });

  it("lets managers create a garden for the organization", async () => {
    getOrganization.mockResolvedValue(view());
    await render(<OrganizationScreen organizationId="o-1" />);

    await fireEvent.press(await screen.findByRole("button", { name: "Create garden" }));

    expect(mockPush).toHaveBeenCalledWith("/gardens/new?organizationId=o-1");
  });

  it("offers a manager the first garden when there are none", async () => {
    getOrganization.mockResolvedValue(view());
    listGardens.mockResolvedValue({ items: [], nextCursor: null });
    await render(<OrganizationScreen organizationId="o-1" />);

    expect(await screen.findByText(/No gardens yet/)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Create garden" })).toHaveLength(1);
  });

  it("doesn't offer creating gardens to members who can't", async () => {
    getOrganization.mockResolvedValue(view(member));
    listGardens.mockResolvedValue({ items: [], nextCursor: null });
    await render(<OrganizationScreen organizationId="o-1" />);

    expect(await screen.findByText(/aren't any gardens here that you can see/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Create garden" })).toBeNull();
  });

  it("nudges a manager who is the only member to invite people", async () => {
    getOrganization.mockResolvedValue(view({ memberCount: 1 }));
    await render(<OrganizationScreen organizationId="o-1" />);

    const nudge = await screen.findByTestId("invite-nudge");
    await fireEvent.press(within(nudge).getByRole("button", { name: "Invite people" }));

    expect(mockPush).toHaveBeenCalledWith("/organizations/o-1/invites");
  });

  it("offers an invite shortcut in the top bar to people who can invite, and no one else", async () => {
    getOrganization.mockResolvedValueOnce(view({ memberCount: 3 }));
    const { unmount } = await render(<OrganizationScreen organizationId="o-1" />);
    await fireEvent.press(await screen.findByRole("button", { name: "Invite people" }));
    expect(mockPush).toHaveBeenCalledWith("/organizations/o-1/invites");
    await unmount();

    getOrganization.mockResolvedValueOnce(view({ ...member, memberCount: 3 }));
    await render(<OrganizationScreen organizationId="o-1" />);
    await screen.findByText("You: Member");
    expect(screen.queryByRole("button", { name: "Invite people" })).toBeNull();
  });

  it("doesn't nudge once there are other members, or for people who can't invite", async () => {
    getOrganization.mockResolvedValueOnce(view({ memberCount: 3 }));
    const { unmount } = await render(<OrganizationScreen organizationId="o-1" />);
    await screen.findByText("You: Manager");
    expect(screen.queryByText("You're the only member so far")).toBeNull();
    await unmount();

    getOrganization.mockResolvedValueOnce(view({ ...member, memberCount: 1 }));
    await render(<OrganizationScreen organizationId="o-1" />);
    await screen.findByText("You: Member");
    expect(screen.queryByRole("button", { name: "Invite people" })).toBeNull();
  });

  it("opens the organization's details from the top bar, for everyone", async () => {
    getOrganization.mockResolvedValue(view(member));
    await render(<OrganizationScreen organizationId="o-1" />);

    await fireEvent.press(await screen.findByRole("button", { name: "Organization details" }));

    expect(mockPush).toHaveBeenCalledWith("/organizations/o-1/details");
  });

  it("goes back, or to the Organizations tab when there's nothing to go back to", async () => {
    getOrganization.mockResolvedValue(view());
    await render(<OrganizationScreen organizationId="o-1" />);

    await fireEvent.press(await screen.findByRole("button", { name: "Back" }));
    expect(mockBack).toHaveBeenCalledTimes(1);

    mockCanGoBack = false;
    await fireEvent.press(screen.getByRole("button", { name: "Back" }));
    expect(mockReplace).toHaveBeenCalledWith("/organizations");
  });

  it("folds a long description, and unfolds it on request", async () => {
    getOrganization.mockResolvedValue(view({ description: "Lettuce. ".repeat(30).trim() }));
    await render(<OrganizationScreen organizationId="o-1" />);

    await fireEvent.press(await screen.findByRole("button", { name: "Show more" }));

    expect(screen.getByRole("button", { name: "Show less" })).toBeTruthy();
  });

  it("can go back, or try again, when the organization can't be loaded", async () => {
    getOrganization.mockRejectedValue(new ApiError(404, "Organization not found."));
    await render(<OrganizationScreen organizationId="o-1" />);

    expect(await screen.findByText("Organization not found.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Organization details" })).toBeNull();
  });

  it("reloads the organization and its gardens when the person comes back", async () => {
    getOrganization.mockResolvedValue(view());
    await render(<OrganizationScreen organizationId="o-1" />);
    await screen.findByText("You: Manager");

    await act(async () => runFocusEffect());
    await act(async () => runFocusEffect());

    expect(getOrganization).toHaveBeenCalledTimes(2);
    expect(listGardens).toHaveBeenCalledTimes(2);
  });
});

describe("OrganizationDetailsScreen", () => {
  it("shows what the organization is, and the ways to manage it to managers", async () => {
    getOrganization.mockResolvedValue(view());
    await render(<OrganizationDetailsScreen organizationId="o-1" />);

    expect(await screen.findByRole("header", { name: "Maple Community Garden Club" })).toBeTruthy();
    expect(screen.getByText("Standard")).toBeTruthy();
    expect(screen.getByText("Manager")).toBeTruthy();
    expect(screen.getByText("25")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Members, 3" }));
    await fireEvent.press(screen.getByRole("button", { name: "Invites" }));
    await fireEvent.press(screen.getByRole("button", { name: "Organization settings" }));
    expect(mockPush.mock.calls).toEqual([
      ["/organizations/o-1/members"],
      ["/organizations/o-1/invites"],
      ["/organizations/o-1/settings"],
    ]);
  });

  it("shows members the organization without the ways to manage it", async () => {
    getOrganization.mockResolvedValue(view({ ...member, memberLimit: null }));
    await render(<OrganizationDetailsScreen organizationId="o-1" />);

    expect(await screen.findByText("Member")).toBeTruthy();
    expect(screen.getByText("No limit")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Members/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Organization settings" })).toBeNull();
  });

  it("offers to try again when the organization can't be loaded", async () => {
    getOrganization.mockRejectedValue(new ApiError(0, "Can't reach the server."));
    await render(<OrganizationDetailsScreen organizationId="o-1" />);

    expect(await screen.findByText("Can't reach the server.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});

describe("leaving an organization", () => {
  async function askToLeave() {
    getOrganization.mockResolvedValue(view(member));
    await render(<OrganizationDetailsScreen organizationId="o-1" />);
    await fireEvent.press(await screen.findByRole("button", { name: "Leave organization" }));
  }

  it("asks first, and does nothing until confirmed", async () => {
    await askToLeave();

    expect(screen.getByText(/You'll lose access to its gardens/)).toBeTruthy();
    expect(leaveOrganization).not.toHaveBeenCalled();
  });

  it("can be cancelled", async () => {
    await askToLeave();

    await fireEvent.press(
      screen.getByRole("button", { name: "Cancel leaving Maple Community Garden Club" }),
    );

    expect(screen.getByRole("button", { name: "Leave organization" })).toBeTruthy();
    expect(leaveOrganization).not.toHaveBeenCalled();
  });

  it("leaves, then goes back past this organization's pages with a message", async () => {
    leaveOrganization.mockResolvedValue(undefined);
    await askToLeave();

    await fireEvent.press(
      screen.getByRole("button", { name: "Yes, leave Maple Community Garden Club" }),
    );

    expect(leaveOrganization).toHaveBeenCalledWith("o-1");
    expect(mockDismissTo).toHaveBeenCalledWith("/organizations");
    expect(takeFlash("organizations")).toBe("You've left Maple Community Garden Club.");
  });

  it("shows the owner Leave greyed out, with why", async () => {
    getOrganization.mockResolvedValue(view({ isOwner: true }));

    await render(<OrganizationDetailsScreen organizationId="o-1" />);

    expect(await screen.findByRole("button", { name: "Leave organization" })).toBeDisabled();
    expect(screen.getByText(/You're the owner\. To leave, first make another member/)).toBeTruthy();
  });

  it("explains why a last manager can't leave, and stays on the page", async () => {
    const message =
      "You're this organization's only manager. Make another member a manager before you leave.";
    leaveOrganization.mockRejectedValue(new ApiError(409, message));
    await askToLeave();

    await fireEvent.press(
      screen.getByRole("button", { name: "Yes, leave Maple Community Garden Club" }),
    );

    expect(await screen.findByText(message)).toBeTruthy();
    expect(mockDismissTo).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Leave organization" })).toBeTruthy();
  });

  it("is offered to managers too", async () => {
    getOrganization.mockResolvedValue(view());
    await render(<OrganizationDetailsScreen organizationId="o-1" />);

    expect(await screen.findByRole("button", { name: "Leave organization" })).toBeTruthy();
  });
});

describe("after joining", () => {
  it("tells a member who can't see any gardens so, without offering to create one", async () => {
    listGardens.mockResolvedValue({ items: [], nextCursor: null });
    getOrganization.mockResolvedValue(
      view({ role: { id: "r-viewer", name: "Viewer" }, capabilities: ["view"] }),
    );

    await render(<OrganizationScreen organizationId="o-1" />);

    expect(
      await screen.findByText("There aren't any gardens here that you can see yet."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Create garden" })).toBeNull();
  });
});

describe("an educational organization's page", () => {
  it("switches between its gardens and its classes", async () => {
    listGardens.mockResolvedValue({ items: [], nextCursor: null });
    jest.mocked(classroomsApi.listClassrooms).mockResolvedValue({ items: [], nextCursor: null });
    getOrganization.mockResolvedValue(view({ organizationType: "educational" }));

    await render(<OrganizationScreen organizationId="o-1" />);
    await fireEvent.press(await screen.findByRole("radio", { name: "Classes" }));

    expect(await screen.findByText("You're not in any classes yet.")).toBeTruthy();
    expect(classroomsApi.listClassrooms).toHaveBeenCalledWith("o-1", {
      scope: "mine",
      cursor: undefined,
    });
  });

  it("isn't offered to a standard organization", async () => {
    listGardens.mockResolvedValue({ items: [], nextCursor: null });
    getOrganization.mockResolvedValue(view());

    await render(<OrganizationScreen organizationId="o-1" />);

    await screen.findByText("Gardens");
    expect(screen.queryByRole("radio", { name: "Classes" })).toBeNull();
  });
});
