import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { ApiError } from "@/lib/api";

import * as api from "./api";
import { NewOrganizationScreen } from "./new-organization-screen";
import { OrganizationSettingsScreen } from "./organization-settings-screen";
import { OrganizationsScreen } from "./organizations-screen";
import type { Organization, OrganizationView } from "./types";

jest.mock("./api");
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
let runFocusEffect: () => void;
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: mockBack }),
  useFocusEffect: (effect: () => void) => {
    runFocusEffect = effect;
  },
}));

const createOrganization = jest.mocked(api.createOrganization);
const getOrganization = jest.mocked(api.getOrganization);
const listOrganizations = jest.mocked(api.listOrganizations);
const updateOrganization = jest.mocked(api.updateOrganization);

function organization(overrides: Partial<Organization> = {}): Organization {
  return {
    id: "o-1",
    name: "Garden Club",
    description: "Saturdays at the lot",
    organizationType: "standard",
    isPublic: false,
    memberLimit: null,
    color: null,
    ownerUserId: "u-1",
    createdByUserId: "u-1",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    ...overrides,
  };
}

function view(overrides: Partial<OrganizationView> = {}): OrganizationView {
  return {
    ...organization(),
    memberCount: 3,
    bannerUrl: null,
    logoUrl: null,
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

beforeEach(() => {
  jest
    .mocked(api.getOrganizationMonth)
    .mockResolvedValue({ from: "2026-06-01", harvests: 0, observations: 0, plantings: 0 });
  jest.clearAllMocks();
});

describe("NewOrganizationScreen", () => {
  it("creates the organization with every setting, then confirms the person manages it", async () => {
    createOrganization.mockResolvedValue(organization({ id: "o-new" }));
    await render(<NewOrganizationScreen />);

    await fireEvent.changeText(screen.getByLabelText("Name"), " Maple School ");
    await fireEvent.changeText(screen.getByLabelText("Description"), "Grades 3 to 5");
    await fireEvent.press(screen.getByRole("radio", { name: "Educational" }));
    await fireEvent.changeText(screen.getByLabelText("Member limit"), "40");
    await fireEvent.press(screen.getByRole("switch", { name: "Public organization" }));
    await fireEvent.press(screen.getByRole("button", { name: "Create organization" }));

    expect(createOrganization).toHaveBeenCalledWith({
      name: "Maple School",
      description: "Grades 3 to 5",
      organizationType: "educational",
      memberLimit: 40,
      isPublic: true,
    });
    expect(await screen.findByText("Organization created")).toBeTruthy();
    expect(screen.getByText("You're the owner of this organization.")).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
    expect(mockReplace).toHaveBeenCalledWith("/organizations/o-new");
  });

  it("starts as a standard, private organization with no limit", async () => {
    createOrganization.mockResolvedValue(organization());
    await render(<NewOrganizationScreen />);

    await fireEvent.changeText(screen.getByLabelText("Name"), "Garden Club");
    await fireEvent.press(screen.getByRole("button", { name: "Create organization" }));

    expect(createOrganization).toHaveBeenCalledWith({
      name: "Garden Club",
      description: undefined,
      organizationType: "standard",
      memberLimit: undefined,
      isPublic: false,
    });
  });

  it("warns that choosing educational can't be undone", async () => {
    await render(<NewOrganizationScreen />);

    expect(screen.queryByText(/can't be changed back to standard/)).toBeNull();
    await fireEvent.press(screen.getByRole("radio", { name: "Educational" }));

    expect(screen.getByText(/can't be changed back to standard/)).toBeTruthy();
  });

  it("explains each invalid field, keeps what was typed, and doesn't call the server", async () => {
    await render(<NewOrganizationScreen />);

    await fireEvent.changeText(screen.getByLabelText("Member limit"), "0");
    await fireEvent.press(screen.getByRole("button", { name: "Create organization" }));

    expect(screen.getByText("Enter a name for the organization.")).toBeTruthy();
    expect(
      screen.getByText("Enter a whole number of 1 or more, or leave it empty for no limit."),
    ).toBeTruthy();
    expect(screen.getByText("Fix the fields marked above, then try again.")).toBeTruthy();
    expect(screen.getByLabelText("Member limit").props.value).toBe("0");
    expect(createOrganization).not.toHaveBeenCalled();
  });

  it("stays on the form, with the reason, when the server refuses", async () => {
    createOrganization.mockRejectedValue(new ApiError(400, "Invalid organization details"));
    await render(<NewOrganizationScreen />);

    await fireEvent.changeText(screen.getByLabelText("Name"), "Garden Club");
    await fireEvent.press(screen.getByRole("button", { name: "Create organization" }));

    expect(await screen.findByText("Invalid organization details")).toBeTruthy();
    expect(screen.queryByText("Organization created")).toBeNull();
    expect(screen.getByLabelText("Name").props.value).toBe("Garden Club");
  });

  it("goes back on Cancel", async () => {
    await render(<NewOrganizationScreen />);

    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));

    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});

describe("OrganizationsScreen", () => {
  it("offers joining from the empty state", async () => {
    listOrganizations.mockResolvedValue({ items: [], nextCursor: null });
    await render(<OrganizationsScreen />);

    await fireEvent.press(
      await screen.findByRole("button", { name: "Join an organization with a code" }),
    );

    expect(mockPush).toHaveBeenCalledWith("/organizations/join");
  });

  it("offers joining from the header once there are organizations", async () => {
    listOrganizations.mockResolvedValue({ items: [view()], nextCursor: null });
    await render(<OrganizationsScreen />);

    await fireEvent.press(
      await screen.findByRole("button", { name: "Join an organization with a code" }),
    );

    expect(mockPush).toHaveBeenCalledWith("/organizations/join");
  });

  it("lists the person's organizations with their role, and opens one", async () => {
    listOrganizations.mockResolvedValue({
      items: [
        view(),
        view({
          id: "o-2",
          name: "Maple School",
          organizationType: "educational",
          memberLimit: 40,
          memberCount: 12,
          isOwner: false,
          role: { id: "r-member", name: "Member" },
        }),
      ],
      nextCursor: null,
    });
    await render(<OrganizationsScreen />);

    expect(await screen.findByText("Garden Club")).toBeTruthy();
    expect(screen.getByText("3 members")).toBeTruthy();
    expect(screen.getByText("Educational, 12 of 40 members")).toBeTruthy();
    expect(screen.getByText("Manager")).toBeTruthy();
    expect(screen.getByText("Member")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Open Maple School" }));
    expect(mockPush).toHaveBeenCalledWith("/organizations/o-2");
  });

  it("says Owner instead of the role for the organization's owner", async () => {
    listOrganizations.mockResolvedValue({ items: [view({ isOwner: true })], nextCursor: null });
    await render(<OrganizationsScreen />);

    expect(await screen.findByText("Owner")).toBeTruthy();
    expect(screen.queryByText("Manager")).toBeNull();
  });

  it("offers creating one from the header once there are organizations", async () => {
    listOrganizations.mockResolvedValue({ items: [view()], nextCursor: null });
    await render(<OrganizationsScreen />);

    expect(await screen.findByRole("header", { name: "Organizations" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Create organization" }));
    expect(mockPush).toHaveBeenCalledWith("/organizations/new");
  });

  it("explains an empty list, with creating one as its only action", async () => {
    listOrganizations.mockResolvedValue({ items: [], nextCursor: null });
    await render(<OrganizationsScreen />);

    expect(await screen.findByText("No organizations yet")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Create organization" })).toHaveLength(1);
    await fireEvent.press(screen.getByRole("button", { name: "Create organization" }));
    expect(mockPush).toHaveBeenCalledWith("/organizations/new");
  });

  it("loads more organizations when there are more", async () => {
    listOrganizations
      .mockResolvedValueOnce({ items: [view()], nextCursor: "c-1" })
      .mockResolvedValueOnce({ items: [view({ id: "o-2", name: "Second" })], nextCursor: null });
    await render(<OrganizationsScreen />);

    await fireEvent.press(await screen.findByRole("button", { name: "Show more organizations" }));

    expect(await screen.findByText("Second")).toBeTruthy();
    expect(listOrganizations).toHaveBeenLastCalledWith({ cursor: "c-1" });
  });

  it("offers to try again when the list can't be loaded", async () => {
    listOrganizations.mockRejectedValue(new ApiError(0, "Can't reach the server."));
    await render(<OrganizationsScreen />);

    expect(await screen.findByText("Can't reach the server.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("reloads when the person comes back to it", async () => {
    listOrganizations.mockResolvedValue({ items: [], nextCursor: null });
    await render(<OrganizationsScreen />);
    await screen.findByText("No organizations yet");

    await act(async () => runFocusEffect());
    await act(async () => runFocusEffect());

    expect(listOrganizations).toHaveBeenCalledTimes(2);
  });
});

describe("OrganizationSettingsScreen", () => {
  it("fills the form with the current settings", async () => {
    getOrganization.mockResolvedValue(view({ memberLimit: 25, isPublic: true }));
    await render(<OrganizationSettingsScreen organizationId="o-1" />);

    expect((await screen.findByLabelText("Name")).props.value).toBe("Garden Club");
    expect(screen.getByLabelText("Description").props.value).toBe("Saturdays at the lot");
    expect(screen.getByLabelText("Member limit").props.value).toBe("25");
    expect(screen.getByRole("switch", { name: "Public organization" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Standard" })).toBeChecked();
    expect(screen.getByText(/3 seats are taken now/)).toBeTruthy();
  });

  it("sends only what changed, and says it was saved", async () => {
    getOrganization.mockResolvedValue(view({ memberLimit: 25 }));
    updateOrganization.mockResolvedValue(
      organization({ name: "Garden Society", memberLimit: null }),
    );
    await render(<OrganizationSettingsScreen organizationId="o-1" />);

    await fireEvent.changeText(await screen.findByLabelText("Name"), "Garden Society");
    await fireEvent.changeText(screen.getByLabelText("Member limit"), "");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(updateOrganization).toHaveBeenCalledWith("o-1", {
      name: "Garden Society",
      memberLimit: null,
    });
    expect(await screen.findByText("Settings saved.")).toBeTruthy();
  });

  it("lets a manager pick the organization's colour, sending only that", async () => {
    getOrganization.mockResolvedValue(view({ color: "teal" }));
    updateOrganization.mockResolvedValue(organization({ color: "plum" }));
    await render(<OrganizationSettingsScreen organizationId="o-1" />);

    expect(await screen.findByRole("radio", { name: "Teal" })).toBeSelected();
    await fireEvent.press(screen.getByRole("radio", { name: "Plum" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(updateOrganization).toHaveBeenCalledWith("o-1", { color: "plum" });
  });

  it("takes the saved message away once something changes again", async () => {
    getOrganization.mockResolvedValue(view());
    updateOrganization.mockResolvedValue(organization({ name: "Garden Society" }));
    await render(<OrganizationSettingsScreen organizationId="o-1" />);

    await fireEvent.changeText(await screen.findByLabelText("Name"), "Garden Society");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("Settings saved.");
    await fireEvent.changeText(screen.getByLabelText("Name"), "Garden Society 2");

    expect(screen.queryByText("Settings saved.")).toBeNull();
  });

  it("doesn't call the server when nothing changed", async () => {
    getOrganization.mockResolvedValue(view());
    await render(<OrganizationSettingsScreen organizationId="o-1" />);

    await fireEvent.press(await screen.findByRole("button", { name: "Save changes" }));

    expect(updateOrganization).not.toHaveBeenCalled();
    expect(screen.getByText(/Nothing to save/)).toBeTruthy();
  });

  it("refuses a limit below the seats already taken, before asking the server", async () => {
    getOrganization.mockResolvedValue(view({ memberCount: 5 }));
    await render(<OrganizationSettingsScreen organizationId="o-1" />);

    await fireEvent.changeText(await screen.findByLabelText("Member limit"), "4");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(
      screen.getByText("The limit can't be lower than the 5 current and invited members."),
    ).toBeTruthy();
    expect(updateOrganization).not.toHaveBeenCalled();
  });

  it("shows an educational organization's type without a way to change it back", async () => {
    getOrganization.mockResolvedValue(view({ organizationType: "educational" }));
    await render(<OrganizationSettingsScreen organizationId="o-1" />);

    expect(await screen.findByText(/can't be changed back to standard/)).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Standard" })).toBeNull();
  });

  it("shows the server's reason when it refuses", async () => {
    getOrganization.mockResolvedValue(view());
    updateOrganization.mockRejectedValue(
      new ApiError(403, "Only a manager can change organization settings."),
    );
    await render(<OrganizationSettingsScreen organizationId="o-1" />);

    await fireEvent.changeText(await screen.findByLabelText("Name"), "Garden Society");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(
      await screen.findByText("Only a manager can change organization settings."),
    ).toBeTruthy();
    expect(screen.queryByText("Settings saved.")).toBeNull();
  });

  it("tells people who can't manage the organization instead of showing the form", async () => {
    getOrganization.mockResolvedValue(
      view({ role: { id: "r-member", name: "Member" }, capabilities: ["view"] }),
    );
    await render(<OrganizationSettingsScreen organizationId="o-1" />);

    expect(
      await screen.findByText("Your role can't change this organization's settings."),
    ).toBeTruthy();
    expect(screen.queryByLabelText("Name")).toBeNull();
  });
});
