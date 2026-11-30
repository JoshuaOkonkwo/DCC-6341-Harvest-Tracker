import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Share } from "react-native";

import { ApiError } from "@/lib/api";

import * as api from "./api";
import { ClassroomInvitesScreen } from "./classroom-invites-screen";
import type { Classroom, ClassroomInvite } from "./types";

jest.mock("./api");

const getClassroom = jest.mocked(api.getClassroom);
const listInvites = jest.mocked(api.listClassroomInvites);
const createInvite = jest.mocked(api.createClassroomInvite);
const revokeInvite = jest.mocked(api.revokeClassroomInvite);

function classroom(overrides: Partial<Classroom> = {}): Classroom {
  return {
    id: "c-1",
    organizationId: "o-1",
    name: "Biology",
    sectionLabel: "Period 2",
    description: null,
    color: "teal",
    status: "active",
    archivedAt: null,
    createdAt: "2026-11-12T00:00:00.000Z",
    updatedAt: "2026-11-12T00:00:00.000Z",
    educators: [{ userId: "u-1", firstName: "Maya", lastName: "Lopez" }],
    studentCount: 3,
    myRole: "educator",
    actions: ["edit", "archive", "view_students", "manage_students"],
    ...overrides,
  };
}

function invite(overrides: Partial<ClassroomInvite> = {}): ClassroomInvite {
  return {
    id: "i-1",
    classroomId: "c-1",
    token: "ABCDE23456",
    expiresAt: "2099-01-01T00:00:00.000Z",
    maxUses: 30,
    useCount: 4,
    revokedAt: null,
    createdAt: "2026-11-15T00:00:00.000Z",
    ...overrides,
  };
}

async function open(found = classroom(), invites = [invite()]) {
  getClassroom.mockResolvedValue(found);
  listInvites.mockResolvedValue({ items: invites, nextCursor: null });
  await render(<ClassroomInvitesScreen classroomId="c-1" />);
  await act(async () => {});
}

const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  jest.clearAllMocks();
  jest
    .spyOn(Share, "share")
    .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
});

describe("ClassroomInvitesScreen", () => {
  it("lists the class's codes as Student codes", async () => {
    await open();

    expect(listInvites).toHaveBeenCalledWith("c-1", { cursor: undefined, all: false });
    expect(screen.getByText("ABCDE23456")).toBeTruthy();
    expect(screen.getByText("Student")).toBeTruthy();
    expect(screen.getByText("4 of 30 uses")).toBeTruthy();
  });

  it("adds the expired and revoked codes when the switch is on", async () => {
    await open(classroom(), []);
    expect(screen.getByText("No working invites.")).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByRole("switch", { name: "Show expired and revoked" }));
    });

    expect(listInvites).toHaveBeenLastCalledWith("c-1", { cursor: undefined, all: true });
    expect(screen.getByText("No invites yet.")).toBeTruthy();
  });

  it("makes a code with the chosen expiry and use limit, and shows it to share", async () => {
    createInvite.mockResolvedValue(invite({ id: "i-2", token: "NEWCODE234", expiresAt: null }));
    await open(classroom(), []);

    await fireEvent.press(screen.getByRole("radio", { name: "Never" }));
    await fireEvent.changeText(screen.getByLabelText("Uses allowed"), "25");
    await fireEvent.press(button("Create invite"));
    await act(async () => {});

    expect(createInvite).toHaveBeenCalledWith("c-1", { expiresIn: "never", maxUses: 25 });
    expect(screen.getByText("NEWCODE234")).toBeTruthy();
    expect(
      screen.getByText(
        "Members of the organization with this code can join as students, with no expiry.",
      ),
    ).toBeTruthy();
    expect(listInvites).toHaveBeenCalledTimes(2);

    await fireEvent.press(button("Share invite"));
    expect(Share.share).toHaveBeenCalledWith({
      message:
        "Join Biology on Harvest Tracker: harvesttracker-d6ht://invites/NEWCODE234\n\nOr enter this code in the app: NEWCODE234",
    });
  });

  it("checks the use limit before sending anything", async () => {
    await open();

    await fireEvent.changeText(screen.getByLabelText("Uses allowed"), "0");
    await fireEvent.press(button("Create invite"));

    expect(screen.getByText("Use a whole number of 1 or more.")).toBeTruthy();
    expect(createInvite).not.toHaveBeenCalled();
  });

  it("shows why a code couldn't be made", async () => {
    createInvite.mockRejectedValue(new ApiError(409, "This class is archived."));
    await open();

    await fireEvent.press(button("Create invite"));
    await act(async () => {});

    expect(screen.getByText("This class is archived.")).toBeTruthy();
  });

  it("revokes a code through its class after a confirmation", async () => {
    revokeInvite.mockResolvedValue(undefined);
    await open();

    await fireEvent.press(button("Revoke invite ABCDE23456"));
    expect(revokeInvite).not.toHaveBeenCalled();
    await fireEvent.press(button("Yes, revoke ABCDE23456"));
    await act(async () => {});

    expect(revokeInvite).toHaveBeenCalledWith("c-1", "i-1");
    expect(listInvites).toHaveBeenCalledTimes(2);
  });

  it("shares a listed code naming the class", async () => {
    await open();

    await fireEvent.press(button("Share invite ABCDE23456"));

    expect(Share.share).toHaveBeenCalledWith({
      message: expect.stringMatching(/^Join Biology on Harvest Tracker: /),
    });
  });

  it("explains an archived class instead of offering new codes", async () => {
    await open(classroom({ status: "archived", archivedAt: "2026-11-14T00:00:00.000Z" }));

    expect(screen.getByText(/This class is archived/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Create invite" })).toBeNull();
  });

  it("tells someone who can't add students so, without asking for the codes", async () => {
    await open(classroom({ myRole: "student", actions: [] }));

    expect(
      screen.getByText("Only this class's educators and Managers can manage its invites."),
    ).toBeTruthy();
    expect(screen.queryByText("ABCDE23456")).toBeNull();
  });

  it("offers to try again when the class can't be loaded", async () => {
    getClassroom.mockRejectedValue(new ApiError(0, "Can't reach the server."));
    listInvites.mockResolvedValue({ items: [], nextCursor: null });
    await render(<ClassroomInvitesScreen classroomId="c-1" />);
    await act(async () => {});

    expect(screen.getByText("Can't reach the server.")).toBeTruthy();
    expect(button("Try again")).toBeTruthy();
  });
});
