import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { takeFlash } from "@/hooks/use-flash";
import { ApiError } from "@/lib/api";

import * as api from "./api";
import { InviteScreen } from "./invite-screen";
import { JoinOrganizationScreen } from "./join-organization-screen";
import type { ClassroomInviteLookup, JoinResult, OrganizationInviteLookup } from "./types";

jest.mock("./api");
const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockCanGoBack = jest.fn();
const mockRouter = { replace: mockReplace, push: mockPush, canGoBack: mockCanGoBack };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: jest.fn(),
}));

const lookUp = jest.mocked(api.lookUpInvite);
const redeem = jest.mocked(api.redeemInvite);

function lookup(overrides: Partial<OrganizationInviteLookup> = {}): OrganizationInviteLookup {
  return {
    kind: "organization",
    organizationId: "o-1",
    organizationName: "Garden Club",
    organizationType: "standard",
    logoUrl: null,
    roleName: "Contributor",
    roleCanViewGardens: true,
    alreadyMember: false,
    ...overrides,
  };
}

function classLookup(overrides: Partial<ClassroomInviteLookup> = {}): ClassroomInviteLookup {
  return {
    kind: "classroom",
    organizationId: "o-1",
    organizationName: "Maple Street Garden Club",
    classroomId: "c-1",
    classroomName: "Biology",
    sectionLabel: "Period 2",
    color: "green",
    logoUrl: null,
    educators: [
      { firstName: "Maya", lastName: "Lopez" },
      { firstName: "Tess", lastName: "Reyes" },
    ],
    alreadyMember: false,
    ...overrides,
  };
}

const JOINED_CLASS: JoinResult = {
  kind: "classroom",
  organizationId: "o-1",
  classroomId: "c-1",
  role: "student",
};

beforeEach(() => {
  jest
    .mocked(api.getOrganizationMonth)
    .mockResolvedValue({ from: "2026-06-01", harvests: 0, observations: 0, plantings: 0 });
  jest.clearAllMocks();
  mockCanGoBack.mockReturnValue(true);
  takeFlash("organization:o-1");
  takeFlash("classroom:c-1");
});

describe("JoinOrganizationScreen", () => {
  it("asks for a code when nothing was typed", async () => {
    await render(<JoinOrganizationScreen />);

    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));

    expect(screen.getByText("Enter the invite code you were given.")).toBeTruthy();
    expect(lookUp).not.toHaveBeenCalled();
  });

  it("opens a class code's invite the same way", async () => {
    lookUp.mockResolvedValue(classLookup());
    await render(<JoinOrganizationScreen />);

    await fireEvent.changeText(screen.getByLabelText("Invite code"), "CLASS23456");
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/invites/CLASS23456"));
  });

  it("explains a class code for someone not in its organization, and stays here", async () => {
    lookUp.mockRejectedValue(
      new ApiError(403, "Join Maple Street Garden Club before joining this class."),
    );
    await render(<JoinOrganizationScreen />);

    await fireEvent.changeText(screen.getByLabelText("Invite code"), "CLASS23456");
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));

    expect(
      await screen.findByText("Join Maple Street Garden Club before joining this class."),
    ).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("tidies what was typed and opens the invite when the code works", async () => {
    lookUp.mockResolvedValue(lookup());
    await render(<JoinOrganizationScreen />);

    await fireEvent.changeText(screen.getByLabelText("Invite code"), " abcde-fgh23 ");
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/invites/ABCDEFGH23"));
    expect(lookUp).toHaveBeenCalledWith("ABCDEFGH23");
  });

  it("accepts a pasted link", async () => {
    lookUp.mockResolvedValue(lookup());
    await render(<JoinOrganizationScreen />);

    await fireEvent.changeText(
      screen.getByLabelText("Invite code"),
      "harvesttracker-d6ht://invites/ABCDEFGH23",
    );
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => expect(lookUp).toHaveBeenCalledWith("ABCDEFGH23"));
  });

  it("explains a code that doesn't work and stays here to fix it", async () => {
    lookUp.mockRejectedValue(new ApiError(404, "This invite isn't valid or has expired."));
    await render(<JoinOrganizationScreen />);

    await fireEvent.changeText(screen.getByLabelText("Invite code"), "WRONG");
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("This invite isn't valid or has expired.")).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Invite code").props.value).toBe("WRONG");
  });

  it("says when there have been too many tries", async () => {
    lookUp.mockRejectedValue(new ApiError(429, "Too many tries. Wait a minute and try again."));
    await render(<JoinOrganizationScreen />);

    await fireEvent.changeText(screen.getByLabelText("Invite code"), "WRONG");
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("Too many tries. Wait a minute and try again.")).toBeTruthy();
  });
});

describe("InviteScreen", () => {
  it("shows what's being joined and doesn't join until asked", async () => {
    lookUp.mockResolvedValue(lookup());

    await render(<InviteScreen token="ABC" />);

    expect(await screen.findByText("Join Garden Club?")).toBeTruthy();
    expect(screen.getByText("Contributor")).toBeTruthy();
    expect(lookUp).toHaveBeenCalledWith("ABC");
    expect(redeem).not.toHaveBeenCalled();
    expect(screen.queryByTestId("invite-logo", { includeHiddenElements: true })).toBeNull();
  });

  it("shows the organization's logo for an organization's code", async () => {
    lookUp.mockResolvedValue(lookup({ logoUrl: "https://example.test/logo.jpg" }));

    await render(<InviteScreen token="ABC" />);

    expect(await screen.findByText("Join Garden Club?")).toBeTruthy();
    expect(screen.getByTestId("invite-logo", { includeHiddenElements: true })).toBeTruthy();
  });

  it("shows the organization's logo for a class's code", async () => {
    lookUp.mockResolvedValue(classLookup({ logoUrl: "https://example.test/logo.jpg" }));

    await render(<InviteScreen token="DEF" />);

    expect(await screen.findByText("Join Biology (Period 2)?")).toBeTruthy();
    expect(screen.getByTestId("invite-logo", { includeHiddenElements: true })).toBeTruthy();
  });

  it("joins, leaves a message for the organization's page, and opens it", async () => {
    lookUp.mockResolvedValue(lookup());
    redeem.mockResolvedValue({ kind: "organization", organizationId: "o-1" } as JoinResult);
    await render(<InviteScreen token="ABC" />);

    await fireEvent.press(await screen.findByRole("button", { name: "Join" }));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/organizations/o-1"));
    expect(redeem).toHaveBeenCalledWith("ABC");
    expect(takeFlash("organization:o-1")).toBe("You've joined Garden Club.");
  });

  it("puts Organizations behind the organization when the link started the app", async () => {
    mockCanGoBack.mockReturnValue(false);
    lookUp.mockResolvedValue(lookup());
    redeem.mockResolvedValue({ kind: "organization", organizationId: "o-1" } as JoinResult);
    await render(<InviteScreen token="ABC" />);

    await fireEvent.press(await screen.findByRole("button", { name: "Join" }));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/organizations/o-1"));
    expect(mockReplace).toHaveBeenCalledWith("/organizations");
  });

  it("goes straight to the organization for someone already in it", async () => {
    lookUp.mockResolvedValue(lookup({ alreadyMember: true }));

    await render(<InviteScreen token="ABC" />);

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/organizations/o-1"));
    expect(screen.queryByRole("button", { name: "Join" })).toBeNull();
    expect(redeem).not.toHaveBeenCalled();
    expect(takeFlash("organization:o-1")).toBe("You're already a member of Garden Club.");
  });

  it("can say no", async () => {
    lookUp.mockResolvedValue(lookup());
    await render(<InviteScreen token="ABC" />);

    await fireEvent.press(await screen.findByRole("button", { name: "Not now" }));

    expect(mockReplace).toHaveBeenCalledWith("/organizations");
    expect(redeem).not.toHaveBeenCalled();
  });

  it("says so when the role can't see the organization's gardens", async () => {
    lookUp.mockResolvedValue(lookup({ roleCanViewGardens: false }));

    await render(<InviteScreen token="ABC" />);

    expect(
      await screen.findByText("This role doesn't include seeing the organization's gardens."),
    ).toBeTruthy();
  });

  it.each([
    [404, "This invite isn't valid or has expired."],
    [409, "This organization has reached its member limit."],
  ])("explains a %i with a way out and no retry", async (status, message) => {
    lookUp.mockRejectedValue(new ApiError(status, message));
    await render(<InviteScreen token="ABC" />);

    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "Go to Organizations" }));
    expect(mockReplace).toHaveBeenCalledWith("/organizations");
  });

  it("can try again after a network problem", async () => {
    lookUp.mockRejectedValueOnce(new ApiError(0, "Can't reach the server."));
    lookUp.mockResolvedValueOnce(lookup());
    await render(<InviteScreen token="ABC" />);

    await fireEvent.press(await screen.findByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Join Garden Club?")).toBeTruthy();
  });

  it("shows why joining failed and stays on the page", async () => {
    lookUp.mockResolvedValue(lookup());
    redeem.mockRejectedValue(new ApiError(409, "This organization has reached its member limit."));
    await render(<InviteScreen token="ABC" />);

    await fireEvent.press(await screen.findByRole("button", { name: "Join" }));

    expect(await screen.findByText("This organization has reached its member limit.")).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});

describe("InviteScreen with a class code", () => {
  it("shows the class, its organization and educators, and that they'll join as a student", async () => {
    lookUp.mockResolvedValue(classLookup());

    await render(<InviteScreen token="ABC" />);

    expect(await screen.findByText("Join Biology (Period 2)?")).toBeTruthy();
    expect(screen.getByText("Maple Street Garden Club")).toBeTruthy();
    expect(screen.getByText("Maya Lopez, Tess Reyes")).toBeTruthy();
    expect(screen.getByText("Student")).toBeTruthy();
    expect(
      screen.getByText("Joining a class doesn't change which gardens you can see or work in."),
    ).toBeTruthy();
    expect(redeem).not.toHaveBeenCalled();
  });

  it("leaves out a missing section, and says when there are no educators", async () => {
    lookUp.mockResolvedValue(classLookup({ sectionLabel: null, educators: [] }));

    await render(<InviteScreen token="ABC" />);

    expect(await screen.findByText("Join Biology?")).toBeTruthy();
    expect(screen.getByText("None yet")).toBeTruthy();
  });

  it("joins, leaves a message for the class's page, and opens it", async () => {
    lookUp.mockResolvedValue(classLookup());
    redeem.mockResolvedValue(JOINED_CLASS);
    await render(<InviteScreen token="ABC" />);

    await fireEvent.press(await screen.findByRole("button", { name: "Join" }));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/classrooms/c-1"));
    expect(takeFlash("classroom:c-1")).toBe("You've joined Biology.");
  });

  it("puts Organizations and the organization behind the class when the link started the app", async () => {
    mockCanGoBack.mockReturnValue(false);
    lookUp.mockResolvedValue(classLookup());
    redeem.mockResolvedValue(JOINED_CLASS);
    await render(<InviteScreen token="ABC" />);

    await fireEvent.press(await screen.findByRole("button", { name: "Join" }));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/classrooms/c-1"));
    expect(mockReplace).toHaveBeenCalledWith("/organizations");
    expect(mockPush.mock.calls).toEqual([["/organizations/o-1"], ["/classrooms/c-1"]]);
  });

  it("goes straight to the class for someone already in it", async () => {
    lookUp.mockResolvedValue(classLookup({ alreadyMember: true }));

    await render(<InviteScreen token="ABC" />);

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/classrooms/c-1"));
    expect(redeem).not.toHaveBeenCalled();
    expect(takeFlash("classroom:c-1")).toBe("You're already in Biology.");
  });

  it.each([
    [403, "Join Maple Street Garden Club before joining this class."],
    [409, "This class is archived."],
  ])("explains a %i with a way out and no retry", async (status, message) => {
    lookUp.mockRejectedValue(new ApiError(status, message));
    await render(<InviteScreen token="ABC" />);

    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.getByRole("button", { name: "Go to Organizations" })).toBeTruthy();
  });
});
