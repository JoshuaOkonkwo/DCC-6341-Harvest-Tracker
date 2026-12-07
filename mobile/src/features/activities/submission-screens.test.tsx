import { act, fireEvent, render, screen } from "@testing-library/react-native";

import * as observationsApi from "@/features/observations/api";
import type { GrowthObservation } from "@/features/observations/types";
import { ApiError } from "@/lib/api";

import { ActivityCard } from "./activity-card";
import { ActivityScreen } from "./activity-screen";
import * as api from "./api";
import { StartWorkScreen } from "./start-work-screen";
import { SubmissionScreen } from "./submission-screen";
import type { Activity, Submission } from "./types";

jest.mock("./api");
jest.mock("@/features/observations/api");
jest.mock("@/features/classrooms/api");
jest.mock("@/features/gardens/api");
jest.mock("@/features/plantings/api");
jest.mock("@/features/plantings/photo-picker", () => ({
  choosePhotos: jest.fn(),
  takePhoto: jest.fn(),
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ session: { user: { id: "u-stu" } } }),
}));
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    back: mockBack,
    canGoBack: () => true,
  }),
  useFocusEffect: () => {},
  // Renders the screen's header buttons, such as the gear, in place.
  Stack: {
    Screen: ({ options }: { options?: { headerRight?: () => React.ReactNode } }) =>
      options?.headerRight?.() ?? null,
  },
}));

const getActivity = jest.mocked(api.getActivity);
const getMySubmission = jest.mocked(api.getMySubmission);
const getParticipation = jest.mocked(api.getParticipation);
const getSubmission = jest.mocked(api.getSubmission);
const startSubmission = jest.mocked(api.startSubmission);
const changeSubmission = jest.mocked(api.changeSubmission);
const submitSubmission = jest.mocked(api.submitSubmission);
const withdrawSubmission = jest.mocked(api.withdrawSubmission);
const reopenSubmission = jest.mocked(api.reopenSubmission);
const listStudentSubmissions = jest.mocked(api.listStudentSubmissions);
const listObservations = jest.mocked(observationsApi.listObservations);

const FUTURE = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

function activity(overrides: Partial<Activity> = {}): Activity {
  return {
    id: "a-1",
    classroomId: "c-1",
    title: "Measure the tomatoes",
    instructions: "Measure each plant.",
    dueAt: FUTURE,
    status: "published",
    publishedAt: "2026-11-28T10:00:00.000Z",
    createdByUserId: "u-teacher",
    createdAt: "2026-11-28T10:00:00.000Z",
    updatedAt: "2026-11-28T10:00:00.000Z",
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
    requirements: [
      {
        id: "r-1",
        requirementType: "measurement",
        metricName: "height",
        expectedUnit: "cm",
        minimumCount: 2,
        instructions: null,
      },
    ],
    actions: [],
    ...overrides,
  };
}

function observation(overrides: Partial<GrowthObservation> = {}): GrowthObservation {
  return {
    id: "o-1",
    plantingId: "p-1",
    observedAt: "2026-11-30T09:30:00.000Z",
    notes: null,
    recordedByUserId: "u-stu",
    createdAt: "2026-11-30T09:30:00.000Z",
    updatedAt: "2026-11-30T09:30:00.000Z",
    measurements: [{ id: "m-1", metricName: "height", value: "18", unit: "cm" }],
    photos: [],
    ...overrides,
  };
}

function submission(overrides: Partial<Submission> = {}): Submission {
  return {
    id: "s-1",
    activityId: "a-1",
    classroomId: "c-1",
    version: 1,
    status: "draft",
    submittedAt: null,
    late: null,
    createdAt: "2026-11-30T10:00:00.000Z",
    updatedAt: "2026-11-30T10:00:00.000Z",
    student: { userId: "u-stu", firstName: "Stu", lastName: "Adams" },
    planting: {
      plantingId: "p-1",
      cropName: "Tomato",
      variety: null,
      gardenBedId: "b-1",
      bedName: "Bed A",
      gardenId: "g-1",
      gardenName: "School garden",
      canView: true,
    },
    observations: [],
    evidence: [],
    requirements: [
      {
        requirementId: "r-1",
        requirementType: "measurement",
        metricName: "height",
        expectedUnit: "cm",
        minimumCount: 2,
        count: 0,
        met: false,
      },
    ],
    actions: ["edit", "submit", "discard"],
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  getActivity.mockResolvedValue(activity());
  listObservations.mockResolvedValue({ items: [], nextCursor: null });
  listStudentSubmissions.mockResolvedValue({ items: [] });
});

describe("a student's work on the activity page", () => {
  it("offers to start work before there is any", async () => {
    getMySubmission.mockResolvedValue({ status: "pending", submission: null });

    await render(<ActivityScreen activityId="a-1" />);
    await fireEvent.press(await screen.findByRole("button", { name: "Start my work" }));

    expect(screen.getByText("Not yet")).toBeTruthy();
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/activities/[activityId]/start",
      params: { activityId: "a-1" },
    });
  });

  it("goes back to a draft", async () => {
    getMySubmission.mockResolvedValue({ status: "pending", submission: submission() });

    await render(<ActivityScreen activityId="a-1" />);
    await fireEvent.press(await screen.findByRole("button", { name: "Carry on with your draft" }));

    expect(mockPush).toHaveBeenCalledWith("/submissions/s-1");
  });

  it("shows nothing to someone who isn't a student of the class", async () => {
    getMySubmission.mockRejectedValue(new ApiError(403, "Only this class's students can …"));

    await render(<ActivityScreen activityId="a-1" />);
    await screen.findByText("Measure the tomatoes");

    expect(screen.queryByText("Your work")).toBeNull();
  });
});

describe("the educator's list of students", () => {
  it("opens the work of a student who has handed something in", async () => {
    getActivity.mockResolvedValue(
      activity({ actions: ["view_participation", "edit", "close", "archive"] }),
    );
    getParticipation.mockResolvedValue({
      activityId: "a-1",
      dueAt: FUTURE,
      counts: { students: 2, submitted: 1, late: 0, missing: 0, pending: 1 },
      students: [
        {
          userId: "u-stu",
          firstName: "Stu",
          lastName: "Adams",
          status: "submitted",
          submissionId: "s-1",
          version: 1,
          submittedAt: "2026-11-30T10:00:00.000Z",
        },
        {
          userId: "u-sam",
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
    await fireEvent.press(
      await screen.findByRole("button", { name: "Open Stu Adams's work, Handed in" }),
    );

    expect(mockPush).toHaveBeenCalledWith("/submissions/s-1");
    expect(screen.queryByRole("button", { name: /Sam Baker/ })).toBeNull();
    expect(getMySubmission).not.toHaveBeenCalled();
  });
});

describe("ActivityCard", () => {
  it("shows educators how many have handed it in", async () => {
    await render(
      <ActivityCard
        activity={activity({
          participation: { students: 5, submitted: 2, late: 1, missing: 1, pending: 1 },
        })}
        onPress={() => {}}
      />,
    );

    expect(screen.getByRole("button", { name: /, 3 of 5 handed in$/ })).toBeTruthy();
    expect(screen.getByText("/5")).toBeTruthy();
  });

  it("shows a student where they stand", async () => {
    await render(
      <ActivityCard
        activity={activity({ myStatus: "pending", hasDraft: true })}
        onPress={() => {}}
      />,
    );

    expect(screen.getByText("Draft")).toBeTruthy();
    expect(screen.getByRole("button", { name: /, Draft$/ })).toBeTruthy();
  });
});

describe("StartWorkScreen", () => {
  it("starts work on the activity's planting and opens the draft", async () => {
    startSubmission.mockResolvedValue(submission());

    await render(<StartWorkScreen activityId="a-1" />);
    await fireEvent.press(await screen.findByRole("button", { name: "Start my work" }));

    expect(startSubmission).toHaveBeenCalledWith("a-1", "p-1");
    expect(mockReplace).toHaveBeenCalledWith("/submissions/s-1");
  });

  it("says when the student can't open the activity's garden", async () => {
    const base = activity();
    getActivity.mockResolvedValue(
      activity({ link: base.link && { ...base.link, canView: false } }),
    );

    await render(<StartWorkScreen activityId="a-1" />);

    expect(
      await screen.findByText("You can't open this garden yet. Ask a Manager for access."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start my work" })).toBeDisabled();
  });

  it("shows why starting failed", async () => {
    startSubmission.mockRejectedValue(
      new ApiError(409, "You already have a draft of this activity. Carry on with that one."),
    );

    await render(<StartWorkScreen activityId="a-1" />);
    await fireEvent.press(await screen.findByRole("button", { name: "Start my work" }));

    expect(
      await screen.findByText("You already have a draft of this activity. Carry on with that one."),
    ).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});

describe("SubmissionScreen", () => {
  it("lets a student tick their own observations to include them", async () => {
    getSubmission.mockResolvedValue(submission());
    listObservations.mockResolvedValue({
      items: [
        observation(),
        observation({ id: "o-other", recordedByUserId: "u-sam", notes: "Sam's" }),
      ],
      nextCursor: null,
    });
    changeSubmission.mockResolvedValue(submission());

    await render(<SubmissionScreen submissionId="s-1" />);
    const box = await screen.findByRole("checkbox", { name: /Include observation from/ });
    await fireEvent.press(box);

    expect(changeSubmission).toHaveBeenCalledWith("s-1", { observationIds: ["o-1"] });
    expect(screen.queryByText("Sam's")).toBeNull();
    // The count follows the tick.
    expect(screen.getByLabelText("height (cm): 1 of 2")).toBeTruthy();
  });

  it("ticks an observation at once, before the save comes back", async () => {
    getSubmission.mockResolvedValue(submission());
    listObservations.mockResolvedValue({ items: [observation()], nextCursor: null });
    let finish: (value: Submission) => void = () => {};
    changeSubmission.mockReturnValue(new Promise((resolve) => (finish = resolve)));

    await render(<SubmissionScreen submissionId="s-1" />);
    const box = await screen.findByRole("checkbox", { name: /Include observation from/ });
    await fireEvent.press(box);

    expect(box).toBeChecked();
    await act(async () => finish(submission()));
  });

  it("counts a ticked observation toward the requirements at once, before the save comes back", async () => {
    getSubmission.mockResolvedValue(submission());
    listObservations.mockResolvedValue({ items: [observation()], nextCursor: null });
    let finish: (value: Submission) => void = () => {};
    changeSubmission.mockReturnValue(new Promise((resolve) => (finish = resolve)));

    await render(<SubmissionScreen submissionId="s-1" />);
    expect(await screen.findByLabelText("height (cm): 0 of 2")).toBeTruthy();
    await fireEvent.press(
      await screen.findByRole("checkbox", { name: /Include observation from/ }),
    );

    expect(await screen.findByLabelText("height (cm): 1 of 2")).toBeTruthy();
    await act(async () => finish(submission()));
  });

  it("puts the count back if saving the tick fails", async () => {
    getSubmission.mockResolvedValue(submission());
    listObservations.mockResolvedValue({ items: [observation()], nextCursor: null });
    changeSubmission.mockRejectedValue(new ApiError(500, "Something went wrong."));

    await render(<SubmissionScreen submissionId="s-1" />);
    await fireEvent.press(
      await screen.findByRole("checkbox", { name: /Include observation from/ }),
    );

    expect(await screen.findByText("Something went wrong.")).toBeTruthy();
    expect(screen.getByLabelText("height (cm): 0 of 2")).toBeTruthy();
  });

  it("unticks it again, with the reason, if the save fails", async () => {
    getSubmission.mockResolvedValue(submission());
    listObservations.mockResolvedValue({ items: [observation()], nextCursor: null });
    changeSubmission.mockRejectedValue(new ApiError(409, "This activity is closed to new work."));

    await render(<SubmissionScreen submissionId="s-1" />);
    const box = await screen.findByRole("checkbox", { name: /Include observation from/ });
    await fireEvent.press(box);

    expect(await screen.findByText("This activity is closed to new work.")).toBeTruthy();
    expect(box).not.toBeChecked();
  });

  it("saves quick taps in order, ending with the last choice", async () => {
    getSubmission.mockResolvedValue(submission());
    listObservations.mockResolvedValue({
      items: [observation(), observation({ id: "o-2" })],
      nextCursor: null,
    });
    let finish: (value: Submission) => void = () => {};
    changeSubmission.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    changeSubmission.mockResolvedValue(submission());

    await render(<SubmissionScreen submissionId="s-1" />);
    const [first, second] = await screen.findAllByRole("checkbox", {
      name: /Include observation from/,
    });
    await fireEvent.press(first!);
    await fireEvent.press(second!);
    expect(changeSubmission).toHaveBeenCalledTimes(1);

    await act(async () => finish(submission()));

    expect(changeSubmission).toHaveBeenCalledTimes(2);
    expect(changeSubmission).toHaveBeenLastCalledWith("s-1", { observationIds: ["o-1", "o-2"] });
  });

  it("shows why work can't be handed in yet", async () => {
    getSubmission.mockResolvedValue(submission());
    submitSubmission.mockRejectedValue(
      new ApiError(
        400,
        "This work doesn't meet the activity's requirements yet. Still needed: 2 more height measurements in cm.",
      ),
    );

    await render(<SubmissionScreen submissionId="s-1" />);
    await fireEvent.press(await screen.findByRole("button", { name: "Hand in" }));

    expect(
      await screen.findByText(
        "This work doesn't meet the activity's requirements yet. Still needed: 2 more height measurements in cm.",
      ),
    ).toBeTruthy();
  });

  it("hands in work that meets the requirements", async () => {
    getSubmission.mockResolvedValue(submission());
    submitSubmission.mockResolvedValue(
      submission({ status: "submitted", submittedAt: "2026-11-30T11:00:00.000Z", late: false }),
    );

    await render(<SubmissionScreen submissionId="s-1" />);
    await fireEvent.press(await screen.findByRole("button", { name: "Hand in" }));

    expect(submitSubmission).toHaveBeenCalledWith("s-1");
    expect(await screen.findByText("Handed in. Your teacher can see it now.")).toBeTruthy();
  });

  it("shows handed-in work at once, without waiting for the page to load again", async () => {
    // The first load answers; the reload after handing in never does.
    getSubmission.mockResolvedValueOnce(submission()).mockReturnValue(new Promise(() => {}));
    submitSubmission.mockResolvedValue(
      submission({
        status: "submitted",
        submittedAt: "2026-11-30T11:00:00.000Z",
        late: false,
        actions: ["withdraw", "start_new_version"],
      }),
    );

    await render(<SubmissionScreen submissionId="s-1" />);
    await fireEvent.press(await screen.findByRole("button", { name: "Hand in" }));

    expect(await screen.findByRole("button", { name: "Withdraw" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hand in" })).toBeNull();
  });

  it("after withdrawing, carries on with the same work as a draft", async () => {
    getSubmission
      .mockResolvedValueOnce(
        submission({
          status: "submitted",
          submittedAt: "2026-11-30T11:00:00.000Z",
          late: false,
          actions: ["withdraw", "start_new_version"],
        }),
      )
      .mockReturnValue(new Promise(() => {}));
    withdrawSubmission.mockResolvedValue(
      submission({
        status: "withdrawn",
        submittedAt: "2026-11-30T11:00:00.000Z",
        late: false,
        actions: ["reopen", "start_new_version"],
      }),
    );
    reopenSubmission.mockResolvedValue(submission());

    await render(<SubmissionScreen submissionId="s-1" />);
    await fireEvent.press(await screen.findByRole("button", { name: "Withdraw" }));
    await fireEvent.press(screen.getByRole("button", { name: "Yes, withdraw this work" }));

    expect(await screen.findByRole("button", { name: "Continue last draft" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start a new version" })).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Continue last draft" }));

    expect(reopenSubmission).toHaveBeenCalledWith("s-1");
    expect(await screen.findByRole("button", { name: "Hand in" })).toBeTruthy();
    expect(screen.getByText("Back to a draft. Change it or hand it in again.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Continue last draft" })).toBeNull();
  });

  it("shows an educator the student's records and their other versions", async () => {
    getSubmission.mockResolvedValue(
      submission({
        student: { userId: "u-other", firstName: "Sam", lastName: "Baker" },
        status: "submitted",
        submittedAt: "2026-11-30T11:00:00.000Z",
        late: true,
        version: 2,
        observations: [observation({ notes: "Looking tall" })],
        actions: [],
      }),
    );
    listStudentSubmissions.mockResolvedValue({
      items: [
        { id: "s-1", version: 2, submittedAt: "2026-11-30T11:00:00.000Z", late: true },
        { id: "s-0", version: 1, submittedAt: "2026-11-29T11:00:00.000Z", late: false },
      ],
    });

    await render(<SubmissionScreen submissionId="s-1" />);

    expect(await screen.findByText("Sam Baker")).toBeTruthy();
    expect(screen.getByText("Handed in late")).toBeTruthy();
    expect(screen.getByText("Looking tall")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hand in" })).toBeNull();
    expect(listObservations).not.toHaveBeenCalled();
    await fireEvent.press(await screen.findByRole("button", { name: /^Version 1/ }));
    expect(mockReplace).toHaveBeenCalledWith("/submissions/s-0");
  });
});
