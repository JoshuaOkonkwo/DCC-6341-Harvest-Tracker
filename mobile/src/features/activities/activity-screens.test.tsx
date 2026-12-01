import { fireEvent, render, screen } from "@testing-library/react-native";

import * as classroomsApi from "@/features/classrooms/api";
import type { Classroom } from "@/features/classrooms/types";
import { takeFlash } from "@/hooks/use-flash";
import { ApiError } from "@/lib/api";

import { ActivitiesScreen } from "./activities-screen";
import { ActivityCard } from "./activity-card";
import { ActivityScreen } from "./activity-screen";
import * as api from "./api";
import { EditActivityScreen } from "./edit-activity-screen";
import { NewActivityScreen } from "./new-activity-screen";
import type { Activity } from "./types";

jest.mock("./api");
jest.mock("@/features/classrooms/api");
jest.mock("@/features/gardens/api");
jest.mock("@/features/plantings/api");
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: mockBack }),
  useFocusEffect: () => {},
  // Renders the screen's header buttons, such as the gear, in place.
  Stack: {
    Screen: ({ options }: { options?: { headerRight?: () => React.ReactNode } }) =>
      options?.headerRight?.() ?? null,
  },
}));

const listActivities = jest.mocked(api.listActivities);
const getActivity = jest.mocked(api.getActivity);
const createActivity = jest.mocked(api.createActivity);
const updateActivity = jest.mocked(api.updateActivity);
const deleteActivity = jest.mocked(api.deleteActivity);
const getParticipation = jest.mocked(api.getParticipation);
const getMySubmission = jest.mocked(api.getMySubmission);
const getClassroom = jest.mocked(classroomsApi.getClassroom);
const listClassroomGardens = jest.mocked(classroomsApi.listClassroomGardens);

function classroom(overrides: Partial<Classroom> = {}): Classroom {
  return {
    id: "c-1",
    organizationId: "o-1",
    name: "Biology",
    sectionLabel: null,
    description: null,
    color: "green",
    status: "active",
    archivedAt: null,
    createdAt: "2026-11-12T00:00:00.000Z",
    updatedAt: "2026-11-12T00:00:00.000Z",
    educators: [],
    studentCount: 2,
    myRole: "educator",
    actions: ["edit", "archive", "view_students", "manage_students", "manage_activities"],
    ...overrides,
  };
}

const FUTURE = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

function activity(overrides: Partial<Activity> = {}): Activity {
  return {
    id: "a-1",
    classroomId: "c-1",
    title: "Measure the tomatoes",
    instructions: "Measure each plant.",
    dueAt: FUTURE,
    status: "draft",
    publishedAt: null,
    createdByUserId: "u-1",
    createdAt: "2026-11-28T00:00:00.000Z",
    updatedAt: "2026-11-28T00:00:00.000Z",
    link: null,
    requirements: [
      {
        id: "q-1",
        requirementType: "measurement",
        metricName: "height",
        expectedUnit: "cm",
        minimumCount: 3,
        instructions: "Measure from the soil",
      },
    ],
    actions: ["edit", "publish", "delete"],
    hasSubmissions: false,
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  listClassroomGardens.mockResolvedValue({ items: [], nextCursor: null });
  getMySubmission.mockResolvedValue({ status: "pending", submission: null });
});

describe("ActivitiesScreen", () => {
  const empty = { items: [], nextCursor: null };

  it("shows overdue, then upcoming, with the closed ones folded away", async () => {
    getClassroom.mockResolvedValue(classroom({ myRole: "student", actions: [] }));
    listActivities.mockImplementation(async (_id, { when } = {}) =>
      when === "overdue"
        ? {
            items: [activity({ id: "a-2", title: "Weigh the beans", status: "published" })],
            nextCursor: null,
          }
        : when === "upcoming"
          ? { items: [activity({ status: "published" })], nextCursor: null }
          : empty,
    );

    await render(<ActivitiesScreen classroomId="c-1" />);

    expect(await screen.findByText("Weigh the beans")).toBeTruthy();
    expect(screen.getByText("Measure the tomatoes")).toBeTruthy();
    expect(listActivities).not.toHaveBeenCalledWith(
      "c-1",
      expect.objectContaining({ when: "past" }),
    );
    expect(screen.queryByRole("button", { name: "Archived" })).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "Closed" }));
    expect(await screen.findByText("No closed activities.")).toBeTruthy();
    expect(listActivities).toHaveBeenCalledWith("c-1", { when: "past", cursor: undefined });
  });

  it("leaves out Overdue while nothing is overdue", async () => {
    getClassroom.mockResolvedValue(classroom({ myRole: "student", actions: [] }));
    listActivities.mockResolvedValue(empty);

    await render(<ActivitiesScreen classroomId="c-1" />);

    expect(
      await screen.findByText(
        "Nothing coming up. New activities appear here once your educators publish them.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Overdue" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Create activity" })).toBeNull();
  });

  it("lets an educator open and create activities, and unfold the archived ones", async () => {
    getClassroom.mockResolvedValue(classroom());
    listActivities.mockImplementation(async (_id, { when } = {}) =>
      when === "upcoming" ? { items: [activity()], nextCursor: null } : empty,
    );

    await render(<ActivitiesScreen classroomId="c-1" />);

    expect(await screen.findByText("Measure the tomatoes")).toBeTruthy();
    await fireEvent.press(
      screen.getByRole("button", { name: /^Open Measure the tomatoes, Draft/ }),
    );
    expect(mockPush).toHaveBeenCalledWith("/activities/a-1");
    await fireEvent.press(screen.getByRole("button", { name: "Create activity" }));
    expect(mockPush).toHaveBeenCalledWith("/classrooms/c-1/activities/new");

    await fireEvent.press(screen.getByRole("button", { name: "Archived" }));
    expect(await screen.findByText("No activities have been archived.")).toBeTruthy();
  });
});

describe("NewActivityScreen", () => {
  async function fillIn() {
    await fireEvent.changeText(screen.getByLabelText("Title"), "Measure the tomatoes");
    await fireEvent.changeText(screen.getByLabelText("Instructions"), "Measure each plant.");
  }

  it("publishes with a requirement and opens the activity", async () => {
    createActivity.mockResolvedValue(activity({ id: "a-9", status: "published" }));

    await render(<NewActivityScreen classroomId="c-1" />);
    await fillIn();
    await fireEvent.press(screen.getByRole("button", { name: "Add a photos requirement" }));
    await fireEvent.press(screen.getByRole("button", { name: "Publish" }));

    expect(createActivity).toHaveBeenCalledWith(
      "c-1",
      expect.objectContaining({
        title: "Measure the tomatoes",
        instructions: "Measure each plant.",
        link: null,
        requirements: [{ requirementType: "photo", minimumCount: 1 }],
        status: "published",
      }),
    );
    expect(mockReplace).toHaveBeenCalledWith("/activities/a-9");
    expect(takeFlash("activity:a-9")).toBe(
      "Activity published. The class's students can see it now.",
    );
  });

  it("won't publish without a requirement, but saves a draft", async () => {
    createActivity.mockResolvedValue(activity({ id: "a-2" }));

    await render(<NewActivityScreen classroomId="c-1" />);
    await fillIn();
    await fireEvent.press(screen.getByRole("button", { name: "Publish" }));

    expect(screen.getByText("Add at least one requirement before publishing.")).toBeTruthy();
    expect(createActivity).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole("button", { name: "Save as draft" }));
    expect(createActivity.mock.calls[0]?.[1]).toMatchObject({ status: "draft", requirements: [] });
  });

  it("shows the server's reason and keeps what was typed", async () => {
    createActivity.mockRejectedValue(
      new ApiError(404, "That bed isn't in one of this class's gardens."),
    );

    await render(<NewActivityScreen classroomId="c-1" />);
    await fillIn();
    await fireEvent.press(screen.getByRole("button", { name: "Save as draft" }));

    expect(await screen.findByText("That bed isn't in one of this class's gardens.")).toBeTruthy();
    expect(screen.getByDisplayValue("Measure the tomatoes")).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});

describe("ActivityScreen", () => {
  it("shows the instructions and requirements, and publishes a draft", async () => {
    getActivity.mockResolvedValue(activity());
    updateActivity.mockResolvedValue(activity({ status: "published" }));

    await render(<ActivityScreen activityId="a-1" />);

    expect(await screen.findByText("Measure each plant.")).toBeTruthy();
    expect(screen.getByText("3 × Height (cm)")).toBeTruthy();
    expect(screen.getByText("Measure from the soil")).toBeTruthy();
    expect(getParticipation).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole("button", { name: "Publish" }));
    expect(updateActivity).toHaveBeenCalledWith("a-1", { status: "published" });
    expect(
      await screen.findByText("Activity published. The class's students can see it now."),
    ).toBeTruthy();
  });

  it("deletes a draft after asking", async () => {
    getActivity.mockResolvedValue(activity());
    deleteActivity.mockResolvedValue(undefined);

    await render(<ActivityScreen activityId="a-1" />);
    await fireEvent.press(await screen.findByRole("button", { name: "Activity options" }));
    await fireEvent.press(screen.getByRole("button", { name: "Delete draft" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, delete Measure the tomatoes" }));

    expect(deleteActivity).toHaveBeenCalledWith("a-1");
    expect(mockBack).toHaveBeenCalled();
    expect(takeFlash("activities:c-1")).toBe("Deleted Measure the tomatoes.");
  });

  it("shows educators who has submitted a published activity", async () => {
    getActivity.mockResolvedValue(
      activity({
        status: "published",
        actions: ["view_participation", "edit", "close", "archive"],
      }),
    );
    getParticipation.mockResolvedValue({
      activityId: "a-1",
      dueAt: FUTURE,
      counts: { students: 2, submitted: 1, late: 0, missing: 0, pending: 1 },
      students: [
        {
          userId: "s-1",
          firstName: "Stu",
          lastName: "Adams",
          status: "submitted",
          submissionId: "x",
          version: 1,
          submittedAt: "2026-11-28T00:00:00.000Z",
        },
        {
          userId: "s-2",
          firstName: "Sam",
          lastName: "Baker",
          status: "pending",
          submissionId: null,
          version: null,
          submittedAt: null,
        },
      ],
    });

    await render(<ActivityScreen activityId="a-1" />);

    expect(await screen.findByLabelText("1 handed in")).toBeTruthy();
    expect(screen.getByLabelText("1 not yet")).toBeTruthy();
    expect(screen.getByText("Stu Adams")).toBeTruthy();
    expect(screen.getAllByText("Not yet")).toHaveLength(2);

    await fireEvent.press(screen.getByRole("button", { name: "Activity options" }));
    expect(screen.getByRole("button", { name: "Edit activity" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Close to new work" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Archive" })).toBeTruthy();
  });

  it("shows a student the activity and where, without managing it", async () => {
    getActivity.mockResolvedValue(
      activity({
        status: "published",
        actions: [],
        hasSubmissions: undefined,
        link: {
          kind: "planting",
          gardenId: "g-1",
          gardenName: "School garden",
          gardenBedId: "b-1",
          bedName: "Bed A",
          plantingId: "p-1",
          cropName: "Tomato",
          variety: null,
          canView: true,
        },
      }),
    );

    await render(<ActivityScreen activityId="a-1" />);
    await fireEvent.press(
      await screen.findByRole("button", { name: "Tomato, Bed A, School garden" }),
    );

    expect(mockPush).toHaveBeenCalledWith("/plantings/p-1");
    expect(screen.queryByRole("button", { name: "Activity options" })).toBeNull();
    expect(getParticipation).not.toHaveBeenCalled();
  });

  it("says a hidden or missing activity wasn't found", async () => {
    getActivity.mockRejectedValue(new ApiError(404, "Activity not found."));

    await render(<ActivityScreen activityId="a-1" />);

    expect(await screen.findByText("Activity not found.")).toBeTruthy();
  });
});

describe("EditActivityScreen", () => {
  it("sends only what changed", async () => {
    getActivity.mockResolvedValue(activity());
    updateActivity.mockResolvedValue(activity({ title: "Photograph the tomatoes" }));

    await render(<EditActivityScreen activityId="a-1" />);
    await fireEvent.changeText(await screen.findByLabelText("Title"), "Photograph the tomatoes");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

    expect(updateActivity).toHaveBeenCalledWith("a-1", { title: "Photograph the tomatoes" });
    expect(mockBack).toHaveBeenCalled();
    expect(takeFlash("activity:a-1")).toBe("Changes saved.");
  });

  it("only shows requirements once students have started", async () => {
    getActivity.mockResolvedValue(activity({ status: "published", hasSubmissions: true }));

    await render(<EditActivityScreen activityId="a-1" />);

    expect(
      await screen.findByText(
        "Students have started this activity, so its requirements and garden can't change.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remove requirement 1" })).toBeNull();
  });
});

describe("ActivityCard", () => {
  const past = "2020-03-03T17:00:00.000Z";

  it("marks a published activity past its due date with a Past due badge, keeping the date as it is", async () => {
    await render(
      <ActivityCard
        activity={activity({ status: "published", dueAt: past })}
        onPress={jest.fn()}
      />,
    );

    expect(screen.getByText(/^Due /)).toBeTruthy();
    expect(screen.getByText("Past due")).toBeTruthy();
    expect(screen.getByRole("button", { name: /, Past due, Due / })).toBeTruthy();
  });

  it("shows no badge on one that isn't due yet, and no Open label", async () => {
    await render(
      <ActivityCard
        activity={activity({ status: "published", dueAt: FUTURE })}
        onPress={jest.fn()}
      />,
    );
    expect(screen.queryByText("Past due")).toBeNull();
    expect(screen.queryByText("Open")).toBeNull();
  });

  it("says a draft isn't visible to students, and doesn't mark it past due", async () => {
    await render(
      <ActivityCard activity={activity({ status: "draft", dueAt: past })} onPress={jest.fn()} />,
    );
    expect(screen.queryByText("Past due")).toBeNull();
    expect(screen.getByText("Draft, not visible to students")).toBeTruthy();
  });
});
