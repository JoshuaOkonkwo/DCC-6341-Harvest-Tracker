import { act, fireEvent, render, screen } from "@testing-library/react-native";

import * as activitiesApi from "@/features/activities/api";
import * as gardensApi from "@/features/gardens/api";
import { takeFlash } from "@/hooks/use-flash";
import { ApiError } from "@/lib/api";

import { AddGardensScreen } from "./add-gardens-screen";
import { AddMembersScreen } from "./add-members-screen";
import * as api from "./api";
import { ClassesSection } from "./classes-section";
import { ClassroomGardensScreen } from "./classroom-gardens-screen";
import { ClassroomDetailsScreen } from "./classroom-details-screen";
import { ClassroomScreen } from "./classroom-screen";
import { ClassroomSettingsScreen } from "./classroom-settings-screen";
import { NewClassroomScreen } from "./new-classroom-screen";
import { PeopleScreen } from "./people-screen";
import type { Classroom, ClassroomSummary } from "./types";

jest.mock("./api");
jest.mock("@/features/gardens/api");
jest.mock("@/features/activities/api");
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockDismissTo = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    back: mockBack,
    dismissTo: mockDismissTo,
    canGoBack: () => true,
  }),
  useFocusEffect: () => {},
}));

const listClassrooms = jest.mocked(api.listClassrooms);
const getClassroom = jest.mocked(api.getClassroom);
const createClassroom = jest.mocked(api.createClassroom);
const updateClassroom = jest.mocked(api.updateClassroom);
const deleteClassroom = jest.mocked(api.deleteClassroom);
const listClassroomMembers = jest.mocked(api.listClassroomMembers);
const listClassroomCandidates = jest.mocked(api.listClassroomCandidates);
const addClassroomMembers = jest.mocked(api.addClassroomMembers);
const listClassroomGardens = jest.mocked(api.listClassroomGardens);
const addClassroomGardens = jest.mocked(api.addClassroomGardens);
const listGardens = jest.mocked(gardensApi.listGardens);
const listActivities = jest.mocked(activitiesApi.listActivities);

function summary(overrides: Partial<ClassroomSummary> = {}): ClassroomSummary {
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
    studentCount: 24,
    myRole: "educator",
    ...overrides,
  };
}

function classroom(overrides: Partial<Classroom> = {}): Classroom {
  return {
    ...summary(),
    actions: ["edit", "archive", "view_students", "manage_students"],
    ...overrides,
  };
}

const MANAGER_ACTIONS: Classroom["actions"] = [
  "edit",
  "archive",
  "view_students",
  "manage_students",
  "delete",
  "manage_educators",
  "manage_gardens",
];

const emptyPage = { items: [], nextCursor: null };

beforeEach(() => {
  jest.clearAllMocks();
});

describe("ClassesSection", () => {
  it("shows a student their classes, without the filter or a way to create one", async () => {
    listClassrooms.mockResolvedValue({
      items: [summary({ myRole: "student" })],
      nextCursor: null,
    });

    await render(<ClassesSection organizationId="o-1" capabilities={["view"]} />);

    await fireEvent.press(
      await screen.findByRole("button", { name: "Open Biology (Period 2), you're a student" }),
    );
    expect(mockPush).toHaveBeenCalledWith("/classrooms/c-1");
    expect(screen.queryByText("All classes")).toBeNull();
    expect(screen.queryByRole("button", { name: "Create class" })).toBeNull();
    expect(listClassrooms).toHaveBeenCalledWith("o-1", { scope: "mine", cursor: undefined });
  });

  it("lets anyone join a class with a code from their own classes", async () => {
    listClassrooms.mockResolvedValue(emptyPage);

    await render(<ClassesSection organizationId="o-1" capabilities={["view", "teach_classes"]} />);

    await fireEvent.press(await screen.findByRole("button", { name: "Join a class with a code" }));
    expect(mockPush).toHaveBeenCalledWith("/organizations/join");
    await fireEvent.press(screen.getByRole("radio", { name: "All classes" }));
    expect(screen.queryByRole("button", { name: "Join a class with a code" })).toBeNull();
  });

  it("lets people who can teach show every class or the archived ones", async () => {
    listClassrooms.mockResolvedValue(emptyPage);

    await render(<ClassesSection organizationId="o-1" capabilities={["view", "teach_classes"]} />);
    await screen.findByText("You're not in any classes yet.");
    await fireEvent.press(screen.getByRole("radio", { name: "Archived" }));

    expect(await screen.findByText("No classes have been archived.")).toBeTruthy();
    expect(listClassrooms).toHaveBeenLastCalledWith("o-1", {
      scope: "archived",
      cursor: undefined,
    });
  });

  it("offers Managers a way to create a class", async () => {
    listClassrooms.mockResolvedValue(emptyPage);

    await render(
      <ClassesSection organizationId="o-1" capabilities={["manage_classrooms", "teach_classes"]} />,
    );
    await fireEvent.press(await screen.findByRole("button", { name: "Create a class" }));

    expect(mockPush).toHaveBeenCalledWith("/organizations/o-1/classrooms/new");
  });
});

describe("NewClassroomScreen", () => {
  it("asks for a name before sending anything", async () => {
    await render(<NewClassroomScreen organizationId="o-1" />);

    await fireEvent.press(screen.getByRole("button", { name: "Create class" }));

    expect(await screen.findByText("Enter a name for the class.")).toBeTruthy();
    expect(createClassroom).not.toHaveBeenCalled();
  });

  it("creates the class with the chosen colour and opens it", async () => {
    createClassroom.mockResolvedValue(classroom({ id: "c-9" }));
    await render(<NewClassroomScreen organizationId="o-1" />);

    await fireEvent.changeText(screen.getByLabelText(/Name/), "Chemistry");
    await fireEvent.press(screen.getByRole("radio", { name: "Plum" }));
    await fireEvent.press(screen.getByRole("button", { name: "Create class" }));

    expect(createClassroom).toHaveBeenCalledWith("o-1", { name: "Chemistry", color: "plum" });
    expect(mockReplace).toHaveBeenCalledWith("/classrooms/c-9");
  });
});

describe("ClassroomScreen", () => {
  beforeEach(() => {
    listActivities.mockResolvedValue({ items: [], nextCursor: null });
    listClassroomGardens.mockResolvedValue({ items: [] } as never);
  });

  it("shows the class's name, section, and students, with its activities first", async () => {
    getClassroom.mockResolvedValue(classroom());

    await render(<ClassroomScreen classroomId="c-1" />);

    expect(await screen.findByRole("header", { name: "Biology" })).toBeTruthy();
    expect(screen.getByText("Period 2, 24 students")).toBeTruthy();
    expect(screen.queryByText(/Maya Lopez/)).toBeNull();
    expect(screen.getByRole("header", { name: "Activities" })).toBeTruthy();
    expect(screen.queryByText("Archived")).toBeNull();
  });

  it("switches between activities and gardens", async () => {
    getClassroom.mockResolvedValue(classroom());
    await render(<ClassroomScreen classroomId="c-1" />);
    await screen.findByRole("header", { name: "Biology" });

    await fireEvent.press(screen.getByRole("radio", { name: "Gardens" }));

    expect(await screen.findByRole("header", { name: "Gardens" })).toBeTruthy();
    expect(listClassroomGardens).toHaveBeenCalledWith("c-1");
  });

  it("gives educators a gear for the class's own page, and an invite shortcut", async () => {
    getClassroom.mockResolvedValue(classroom());
    await render(<ClassroomScreen classroomId="c-1" />);
    await screen.findByRole("header", { name: "Biology" });

    await fireEvent.press(screen.getByRole("button", { name: "Class options" }));
    expect(mockPush).toHaveBeenCalledWith("/classrooms/c-1/details");
    await fireEvent.press(screen.getByRole("button", { name: "Invite students" }));
    expect(mockPush).toHaveBeenCalledWith("/classrooms/c-1/invites");
  });

  it("gives students an ⓘ instead, and keeps the student count from them", async () => {
    getClassroom.mockResolvedValue(classroom({ myRole: "student", actions: [] }));
    await render(<ClassroomScreen classroomId="c-1" />);
    await screen.findByRole("header", { name: "Biology" });

    expect(screen.getByText("Period 2")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Class options" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Invite students" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "About this class" }));
    expect(mockPush).toHaveBeenCalledWith("/classrooms/c-1/details");
  });

  it("says when the class is archived, as text", async () => {
    getClassroom.mockResolvedValue(classroom({ status: "archived" }));
    await render(<ClassroomScreen classroomId="c-1" />);

    expect(await screen.findByText("Archived")).toBeTruthy();
    expect(screen.getByText("Period 2, 24 students")).toBeTruthy();
  });
});

describe("ClassroomDetailsScreen", () => {
  it("lists people, invites, and settings for educators, and what the class is", async () => {
    getClassroom.mockResolvedValue(classroom());
    await render(<ClassroomDetailsScreen classroomId="c-1" />);

    await fireEvent.press(await screen.findByRole("button", { name: "People, 24 students" }));
    expect(mockPush).toHaveBeenCalledWith("/classrooms/c-1/people");
    await fireEvent.press(screen.getByRole("button", { name: "Invite students" }));
    expect(mockPush).toHaveBeenCalledWith("/classrooms/c-1/invites");
    await fireEvent.press(screen.getByRole("button", { name: "Class settings" }));
    expect(mockPush).toHaveBeenCalledWith("/classrooms/c-1/settings");
    expect(screen.getByText("Educator")).toBeTruthy();
  });

  it("shows students the people, but not the invites or settings", async () => {
    getClassroom.mockResolvedValue(classroom({ myRole: "student", actions: [] }));
    await render(<ClassroomDetailsScreen classroomId="c-1" />);

    expect(await screen.findByRole("button", { name: "People" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Invite students" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Class settings" })).toBeNull();
    expect(screen.getByText("Student")).toBeTruthy();
  });
});

describe("PeopleScreen", () => {
  it("lists educators and, for educators, students, with a way to add students", async () => {
    getClassroom.mockResolvedValue(classroom());
    listClassroomMembers.mockImplementation(async (_id, { role }) => ({
      items: [
        {
          id: `m-${role}`,
          organizationMembershipId: `om-${role}`,
          userId: `u-${role}`,
          firstName: role === "educator" ? "Maya" : "Stu",
          lastName: "Test",
          role,
        },
      ],
      nextCursor: null,
    }));

    await render(<PeopleScreen classroomId="c-1" />);

    expect(await screen.findByText("Stu Test")).toBeTruthy();
    expect(screen.getByText("Maya Test")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Add students" }));
    expect(mockPush).toHaveBeenCalledWith("/classrooms/c-1/add-students");
    expect(screen.queryByRole("button", { name: "Add educators" })).toBeNull();
  });

  it("doesn't ask for the students when the person can't see them", async () => {
    getClassroom.mockResolvedValue(classroom({ myRole: "student", actions: [] }));
    listClassroomMembers.mockResolvedValue(emptyPage);

    await render(<PeopleScreen classroomId="c-1" />);

    await screen.findByText("This class has no educators yet.");
    expect(listClassroomMembers).not.toHaveBeenCalledWith(
      "c-1",
      expect.objectContaining({ role: "student" }),
    );
  });
});

describe("AddMembersScreen", () => {
  it("adds the people ticked, then goes back with a message", async () => {
    listClassroomCandidates.mockResolvedValue({
      items: [
        {
          organizationMembershipId: "om-1",
          userId: "u-1",
          firstName: "Ana",
          lastName: "B",
          roleName: "Viewer",
        },
        {
          organizationMembershipId: "om-2",
          userId: "u-2",
          firstName: "Ben",
          lastName: "C",
          roleName: "Viewer",
        },
      ],
      nextCursor: null,
    });
    addClassroomMembers.mockResolvedValue({ added: 1 });
    await render(<AddMembersScreen classroomId="c-1" role="student" />);

    await fireEvent.press(await screen.findByRole("checkbox", { name: "Ben C, Viewer" }));
    await fireEvent.press(screen.getByRole("button", { name: "Add 1 student" }));

    expect(addClassroomMembers).toHaveBeenCalledWith("c-1", "student", ["om-2"]);
    expect(takeFlash("classroom-people:c-1")).toBe("Added 1 student.");
    expect(mockBack).toHaveBeenCalled();
  });

  it("explains when no one can be an educator", async () => {
    listClassroomCandidates.mockResolvedValue(emptyPage);

    await render(<AddMembersScreen classroomId="c-1" role="educator" />);

    expect(
      await screen.findByText(
        "No one else can be an educator. Educators must be Managers or Contributors.",
      ),
    ).toBeTruthy();
  });

  it("keeps the choice and shows the reason when adding fails", async () => {
    listClassroomCandidates.mockResolvedValue({
      items: [
        {
          organizationMembershipId: "om-1",
          userId: "u-1",
          firstName: "Ana",
          lastName: "B",
          roleName: "Viewer",
        },
      ],
      nextCursor: null,
    });
    addClassroomMembers.mockRejectedValue(new ApiError(404, "Member not found."));
    await render(<AddMembersScreen classroomId="c-1" role="student" />);

    await fireEvent.press(await screen.findByRole("checkbox", { name: "Ana B, Viewer" }));
    await fireEvent.press(screen.getByRole("button", { name: "Add 1 student" }));

    expect(await screen.findByText("Member not found.")).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
  });
});

describe("ClassroomGardensScreen", () => {
  it("warns Managers when students can't record, with a way to change access", async () => {
    getClassroom.mockResolvedValue(classroom({ actions: MANAGER_ACTIONS }));
    listClassroomGardens.mockResolvedValue({
      items: [{ id: "g-1", name: "Back plot", description: null, studentsWhoCantRecord: 3 }],
      nextCursor: null,
    });

    await render(<ClassroomGardensScreen classroomId="c-1" />);

    expect(
      await screen.findByText("3 students in this class can't record observations here."),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("link", { name: "Change who can access it" }));
    expect(mockPush).toHaveBeenCalledWith("/gardens/g-1/access?organizationId=o-1");
  });

  it("tells an educator who isn't a Manager who can fix it", async () => {
    getClassroom.mockResolvedValue(classroom());
    listClassroomGardens.mockResolvedValue({
      items: [{ id: "g-1", name: "Back plot", description: null, studentsWhoCantRecord: 1 }],
      nextCursor: null,
    });

    await render(<ClassroomGardensScreen classroomId="c-1" />);

    expect(await screen.findByText("A Manager can give them access.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add gardens" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit gardens" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Take Back plot off this class" })).toBeNull();
  });
});

describe("taking things off a class", () => {
  it("removes a student from Edit, with the × and a confirmation", async () => {
    getClassroom.mockResolvedValue(classroom());
    listClassroomMembers.mockImplementation(async (_id, { role }) => ({
      items:
        role === "student"
          ? [
              {
                id: "m-1",
                organizationMembershipId: "om-1",
                userId: "u-2",
                firstName: "Stu",
                lastName: "Test",
                role: "student" as const,
              },
            ]
          : [],
      nextCursor: null,
    }));
    jest.mocked(api.removeClassroomMember).mockResolvedValue(undefined);
    await render(<PeopleScreen classroomId="c-1" />);

    expect(await screen.findByText("Stu Test")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remove Stu Test from this class" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit educators" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Edit students" }));
    await fireEvent.press(screen.getByRole("button", { name: "Remove Stu Test from this class" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, remove Stu Test" }));

    expect(api.removeClassroomMember).toHaveBeenCalledWith("m-1");
  });

  it("takes a garden off from Edit, with the × and a confirmation", async () => {
    getClassroom.mockResolvedValue(classroom({ actions: MANAGER_ACTIONS }));
    listClassroomGardens.mockResolvedValue({
      items: [{ id: "g-1", name: "Back plot", description: null, studentsWhoCantRecord: 0 }],
      nextCursor: null,
    });
    jest.mocked(api.removeClassroomGarden).mockResolvedValue(undefined);
    await render(<ClassroomGardensScreen classroomId="c-1" />);

    expect(await screen.findByText("Back plot")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Take Back plot off this class" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Edit gardens" }));
    await fireEvent.press(screen.getByRole("button", { name: "Take Back plot off this class" }));
    await fireEvent.press(
      screen.getByRole("button", { name: "Yes, take Back plot off this class" }),
    );

    expect(api.removeClassroomGarden).toHaveBeenCalledWith("c-1", "g-1");
  });

  it("hides the × again on Done, and doesn't open a garden while editing", async () => {
    getClassroom.mockResolvedValue(classroom({ actions: MANAGER_ACTIONS }));
    listClassroomGardens.mockResolvedValue({
      items: [{ id: "g-1", name: "Back plot", description: null, studentsWhoCantRecord: 0 }],
      nextCursor: null,
    });
    await render(<ClassroomGardensScreen classroomId="c-1" />);

    await fireEvent.press(await screen.findByRole("button", { name: "Edit gardens" }));
    await fireEvent.press(screen.getByRole("button", { name: "Open Back plot" }));
    expect(mockPush).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole("button", { name: "Done editing gardens" }));
    expect(screen.queryByRole("button", { name: "Take Back plot off this class" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Open Back plot" }));
    expect(mockPush).toHaveBeenCalledWith("/gardens/g-1");
  });
});

describe("AddGardensScreen", () => {
  it("says so when the organization has no gardens at all", async () => {
    getClassroom.mockResolvedValue(classroom({ actions: MANAGER_ACTIONS }));
    listClassroomGardens.mockResolvedValue(emptyPage);
    listGardens.mockResolvedValue(emptyPage);

    await render(<AddGardensScreen classroomId="c-1" />);

    expect(
      await screen.findByText(
        "This organization has no gardens yet. Create one from the organization's Gardens.",
      ),
    ).toBeTruthy();
  });

  it("offers the organization's gardens that aren't on the class yet", async () => {
    getClassroom.mockResolvedValue(classroom({ actions: MANAGER_ACTIONS }));
    listClassroomGardens.mockResolvedValue({
      items: [{ id: "g-1", name: "Back plot", description: null }],
      nextCursor: null,
    });
    listGardens.mockResolvedValue({
      items: [
        { id: "g-1", name: "Back plot" },
        { id: "g-2", name: "Greenhouse" },
      ] as Awaited<ReturnType<typeof gardensApi.listGardens>>["items"],
      nextCursor: null,
    });
    addClassroomGardens.mockResolvedValue(undefined);
    await render(<AddGardensScreen classroomId="c-1" />);

    await fireEvent.press(await screen.findByRole("checkbox", { name: "Greenhouse" }));
    expect(screen.queryByRole("checkbox", { name: "Back plot" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Add 1 garden" }));

    expect(listGardens).toHaveBeenCalledWith({ cursor: undefined, organizationId: "o-1" });
    expect(addClassroomGardens).toHaveBeenCalledWith("c-1", ["g-2"]);
    expect(mockBack).toHaveBeenCalled();
  });
});

describe("ClassroomSettingsScreen", () => {
  it("saves only what changed", async () => {
    getClassroom.mockResolvedValue(classroom());
    updateClassroom.mockResolvedValue(classroom());
    await render(<ClassroomSettingsScreen classroomId="c-1" />);

    await fireEvent.changeText(await screen.findByLabelText(/Name/), "Botany");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(updateClassroom).toHaveBeenCalledWith("c-1", { name: "Botany" });
    expect(mockBack).toHaveBeenCalled();
  });

  it("archives after a confirmation", async () => {
    getClassroom.mockResolvedValue(classroom());
    updateClassroom.mockResolvedValue(classroom({ status: "archived" }));
    await render(<ClassroomSettingsScreen classroomId="c-1" />);

    await fireEvent.press(await screen.findByRole("button", { name: "Archive class" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, archive Biology" }));

    expect(updateClassroom).toHaveBeenCalledWith("c-1", { status: "archived" });
    expect(takeFlash("classroom:c-1")).toBe("Class archived. Students no longer see it.");
  });

  it("lets only Managers delete, and goes back to the organization", async () => {
    getClassroom.mockResolvedValue(classroom());
    await render(<ClassroomSettingsScreen classroomId="c-1" />);
    await screen.findByRole("button", { name: "Archive class" });
    expect(screen.queryByRole("button", { name: "Delete class" })).toBeNull();
  });

  it("deletes for a Manager after a confirmation", async () => {
    getClassroom.mockResolvedValue(classroom({ actions: MANAGER_ACTIONS }));
    deleteClassroom.mockResolvedValue(undefined);
    await render(<ClassroomSettingsScreen classroomId="c-1" />);

    await fireEvent.press(await screen.findByRole("button", { name: "Delete class" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, delete class" }));
    await act(async () => {});

    expect(deleteClassroom).toHaveBeenCalledWith("c-1");
    expect(mockDismissTo).toHaveBeenCalledWith("/organizations/o-1");
    expect(takeFlash("organization:o-1")).toBe("Deleted Biology.");
  });
});
