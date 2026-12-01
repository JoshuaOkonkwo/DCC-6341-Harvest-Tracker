import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { ApiError } from "@/lib/api";
import { toDateText } from "@/lib/date-text";

import * as api from "./api";
import { GrowthStages } from "./growth-stages";
import type { Milestone, PlantingStages } from "./types";

jest.mock("./api");
jest.mock("expo-router", () => ({ useFocusEffect: jest.fn() }));
let mockReduceMotion = false;
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("react-native-reanimated"),
  useReducedMotion: () => mockReduceMotion,
}));

const listMilestones = jest.mocked(api.listMilestones);
const markStage = jest.mocked(api.markStage);
const unmarkMilestone = jest.mocked(api.unmarkMilestone);
const recordMilestoneViews = jest.mocked(api.recordMilestoneViews);

function milestone(overrides: Partial<Milestone> = {}): Milestone {
  return {
    id: "m-planted",
    stage: "planted",
    reachedAt: "2026-03-15T12:00:00.000Z",
    recordedByUserId: "u-1",
    createdAt: "2026-03-15T12:00:00.000Z",
    ...overrides,
  };
}

const LEAVES = milestone({
  id: "m-leaves",
  stage: "true_leaves",
  reachedAt: "2026-04-02T16:00:00.000Z",
});

// A root crop from seed, which has reached Planted and True leaves.
function stages(overrides: Partial<PlantingStages> = {}): PlantingStages {
  return {
    stages: [
      { stage: "planted", markedByHand: false, milestone: milestone() },
      { stage: "sprouted", markedByHand: true, milestone: null },
      { stage: "true_leaves", markedByHand: true, milestone: LEAVES },
      { stage: "growing", markedByHand: true, milestone: null },
      { stage: "first_harvest", markedByHand: false, milestone: null },
      { stage: "crop_completed", markedByHand: false, milestone: null },
    ],
    celebrate: null,
    ...overrides,
  };
}

async function show(canMark: boolean, answer = stages()) {
  listMilestones.mockResolvedValue(answer);
  await render(<GrowthStages plantingId="p-1" canMark={canMark} />);
  await act(async () => {});
}

const button = (name: string) => screen.getByRole("button", { name });

// The stages after Growing is marked, as they reload.
function withGrowing(marked: Milestone) {
  const after = stages();
  after.stages[3] = { stage: "growing", markedByHand: true, milestone: marked };
  return after;
}

// The timeline's dots and line are hidden from screen readers.
const HIDDEN = { includeHiddenElements: true };

// How filled in a dot or a line is: 1 when reached, 0 when to come.
const dotFill = (stage: string) =>
  StyleSheet.flatten(screen.getByTestId(`dot-${stage}`, HIDDEN).props.style).opacity;
const lineFill = (stage: string) =>
  StyleSheet.flatten(screen.getByTestId(`line-into-${stage}`, HIDDEN).props.style).height;

beforeEach(() => {
  jest.clearAllMocks();
  // Most tests don't wait for the timeline to fill in; the one that does turns this off.
  mockReduceMotion = true;
  recordMilestoneViews.mockResolvedValue(undefined);
});

describe("GrowthStages", () => {
  it("shows each stage that applies, reached or to come, to someone who can only view", async () => {
    await show(false);

    expect(listMilestones).toHaveBeenCalledWith("p-1");
    expect(screen.getByText("Planted")).toBeTruthy();
    expect(screen.getByText("True leaves")).toBeTruthy();
    expect(screen.getByText("Reached Apr 2, 2026")).toBeTruthy();
    expect(screen.getByText("First shoot breaks through the soil")).toBeTruthy();
    expect(screen.getByText("Reached by recording a harvest")).toBeTruthy();
    expect(screen.queryByText(/To come/)).toBeNull();
    expect(screen.queryByText("Flowering")).toBeNull();
    expect(screen.queryByRole("button", { name: /mark|unmark/i })).toBeNull();
  });

  it("offers marking stages to come and unmarking ones marked by hand, but not automatic ones", async () => {
    await show(true);

    expect(button("Mark Sprouted reached")).toBeTruthy();
    expect(button("Mark Growing reached")).toBeTruthy();
    expect(button("Unmark True leaves")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /Planted|First harvest|Crop completed/ }),
    ).toBeNull();
  });

  it("marks a stage on the day given, then celebrates it", async () => {
    await show(true);
    const marked = milestone({ id: "m-growing", stage: "growing" });
    markStage.mockResolvedValue(marked);
    listMilestones.mockResolvedValue(withGrowing(marked));

    await fireEvent.press(button("Mark Growing reached"));
    const date = screen.getByLabelText("Date growing was reached");
    expect(date.props.value).toBe(toDateText(new Date()));
    await fireEvent.changeText(date, "2026-04-10");
    await fireEvent.press(button("Save Growing"));

    expect(markStage).toHaveBeenCalledWith(
      "p-1",
      "growing",
      new Date(2026, 3, 10, 12).toISOString(),
    );
    expect(await screen.findByText("Growing!")).toBeTruthy();
    expect(screen.getByText("Your plant is settling in and growing strong!")).toBeTruthy();
    expect(listMilestones).toHaveBeenCalledTimes(2);

    await fireEvent.press(button("Keep growing"));
    expect(screen.queryByText("Growing!")).toBeNull();
    expect(recordMilestoneViews).not.toHaveBeenCalled();
  });

  it("waits for the stages to reload with the stage marked before celebrating it", async () => {
    await show(true);
    const marked = milestone({ id: "m-growing", stage: "growing" });
    markStage.mockResolvedValue(marked);
    let reload: (answer: PlantingStages) => void = () => undefined;
    listMilestones.mockReturnValue(new Promise((resolve) => (reload = resolve)));

    await fireEvent.press(button("Mark Growing reached"));
    await fireEvent.press(button("Save Growing"));

    // No empty dialog, and no congratulation before the timeline shows the stage.
    expect(screen.queryByText("Growing!")).toBeNull();
    expect(screen.queryByRole("button", { name: "Keep growing" })).toBeNull();

    await act(async () => reload(withGrowing(marked)));

    expect(screen.getByText("Growing!")).toBeTruthy();
  });

  it("refuses a date that isn't real or is in the future, without asking the server", async () => {
    await show(true);

    await fireEvent.press(button("Mark Sprouted reached"));
    const date = screen.getByLabelText("Date sprouted was reached");
    await fireEvent.changeText(date, "2026-02-30");
    await fireEvent.press(button("Save Sprouted"));
    expect(
      screen.getByText("Enter a real date as YYYY-MM-DD, for example 2026-04-02."),
    ).toBeTruthy();

    await fireEvent.changeText(date, "2999-01-01");
    await fireEvent.press(button("Save Sprouted"));
    expect(screen.getByText("Choose a date that isn't in the future.")).toBeTruthy();
    expect(markStage).not.toHaveBeenCalled();
  });

  it("shows the server's reason and keeps the date when marking is refused", async () => {
    await show(true);
    markStage.mockRejectedValue(
      new ApiError(400, "Invalid milestone details: reachedAt: Can't be after True leaves"),
    );

    await fireEvent.press(button("Mark Sprouted reached"));
    await fireEvent.changeText(screen.getByLabelText("Date sprouted was reached"), "2026-04-05");
    await fireEvent.press(button("Save Sprouted"));

    expect(
      await screen.findByText("Invalid milestone details: reachedAt: Can't be after True leaves"),
    ).toBeTruthy();
    expect(screen.getByLabelText("Date sprouted was reached").props.value).toBe("2026-04-05");
  });

  it("celebrates a stage reached since the person last looked, once", async () => {
    await show(false, stages({ celebrate: LEAVES }));

    expect(screen.getByText("True leaves!")).toBeTruthy();
    expect(screen.getByText("Look at those leaves! Your plant is growing stronger!")).toBeTruthy();

    await fireEvent.press(button("Keep growing"));

    expect(screen.queryByText("True leaves!")).toBeNull();
    expect(recordMilestoneViews).toHaveBeenCalledWith("p-1");
  });

  describe("confetti", () => {
    // Harvested, with First harvest not yet seen.
    function harvested() {
      const first = milestone({ id: "m-first", stage: "first_harvest" });
      const answer = stages({ celebrate: first });
      answer.stages[4] = { stage: "first_harvest", markedByHand: false, milestone: first };
      return answer;
    }

    it("bursts from the check mark with every congratulation", async () => {
      mockReduceMotion = false;
      await show(false, stages({ celebrate: LEAVES }));

      expect(screen.getByText("True leaves!")).toBeTruthy();
      expect(screen.getAllByTestId("confetti", HIDDEN)).toHaveLength(1);

      await fireEvent.press(button("Keep growing"));
      expect(screen.queryByTestId("confetti", HIDDEN)).toBeNull();
    });

    it("fires the corner cannons too for a harvest", async () => {
      mockReduceMotion = false;
      await show(false, harvested());

      expect(screen.getByText("First harvest!")).toBeTruthy();
      // The burst and a cannon in each bottom corner.
      expect(screen.getAllByTestId("confetti", HIDDEN)).toHaveLength(3);
    });

    it("isn't shown under Reduce Motion", async () => {
      await show(false, harvested());

      expect(screen.getByText("First harvest!")).toBeTruthy();
      expect(screen.queryByTestId("confetti", HIDDEN)).toBeNull();
    });
  });

  it("unmarks a stage after asking, naming the later stages that go with it", async () => {
    const answer = stages();
    answer.stages[3] = {
      stage: "growing",
      markedByHand: true,
      milestone: milestone({ id: "m-growing", stage: "growing" }),
    };
    await show(true, answer);
    unmarkMilestone.mockResolvedValue(undefined);

    await fireEvent.press(button("Unmark Growing"));
    expect(screen.getByText("Unmark Growing? Use this if it was marked by mistake.")).toBeTruthy();
    await fireEvent.press(button("Cancel unmarking Growing"));

    await fireEvent.press(button("Unmark True leaves"));
    expect(
      screen.getByText("Unmark True leaves and Growing? Use this if they were marked by mistake."),
    ).toBeTruthy();
    await fireEvent.press(button("Yes, unmark True leaves"));

    expect(unmarkMilestone).toHaveBeenCalledWith("m-leaves");
    expect(listMilestones).toHaveBeenCalledTimes(2);
  });

  it("doesn't offer unmarking once the planting has been harvested", async () => {
    const answer = stages();
    answer.stages[4] = {
      stage: "first_harvest",
      markedByHand: false,
      milestone: milestone({ id: "m-harvest", stage: "first_harvest" }),
    };
    await show(true, answer);

    expect(screen.queryByRole("button", { name: /^Unmark/ })).toBeNull();
    expect(button("Mark Growing reached")).toBeTruthy();
  });

  it("keeps the question open with the reason when unmarking fails", async () => {
    await show(true);
    unmarkMilestone.mockRejectedValue(new ApiError(403, "You do not have permission."));

    await fireEvent.press(button("Unmark True leaves"));
    await fireEvent.press(button("Yes, unmark True leaves"));

    expect(await screen.findByText("You do not have permission.")).toBeTruthy();
    expect(button("Cancel unmarking True leaves")).toBeTruthy();
  });

  it("joins the dots with a line, filled between stages that are both reached", async () => {
    const answer = stages();
    answer.stages[1] = {
      stage: "sprouted",
      markedByHand: true,
      milestone: milestone({ id: "m-sprouted", stage: "sprouted" }),
    };
    await show(false, answer);

    expect(dotFill("planted")).toBe(1);
    expect(dotFill("sprouted")).toBe(1);
    expect(dotFill("growing")).toBe(0);
    expect(lineFill("sprouted")).toBe("100%");
    expect(lineFill("true_leaves")).toBe("100%");
    expect(lineFill("growing")).toBe("0%");
  });

  it("fills in a stage marked while showing, then celebrates it", async () => {
    mockReduceMotion = false;
    await show(true);
    const marked = milestone({ id: "m-growing", stage: "growing" });
    markStage.mockResolvedValue(marked);
    const after = stages();
    after.stages[3] = { stage: "growing", markedByHand: true, milestone: marked };
    listMilestones.mockResolvedValue(after);

    await fireEvent.press(button("Mark Growing reached"));
    await fireEvent.press(button("Save Growing"));

    // Still filling: the congratulation waits for it.
    expect(dotFill("growing")).toBeLessThan(1);
    expect(screen.queryByText("Growing!")).toBeNull();

    await act(() => new Promise((resolve) => setTimeout(resolve, 1000)));
    expect(screen.getByText("Growing!")).toBeTruthy();
    expect(dotFill("growing")).toBe(1);
    expect(lineFill("growing")).toBe("100%");
  });

  it("fills a stage in at once under Reduce Motion", async () => {
    await show(true);
    const marked = milestone({ id: "m-growing", stage: "growing" });
    markStage.mockResolvedValue(marked);
    const after = stages();
    after.stages[3] = { stage: "growing", markedByHand: true, milestone: marked };
    listMilestones.mockResolvedValue(after);

    await fireEvent.press(button("Mark Growing reached"));
    await fireEvent.press(button("Save Growing"));
    await act(async () => {});

    expect(dotFill("growing")).toBe(1);
    expect(screen.getByText("Growing!")).toBeTruthy();
  });

  it("offers to try again when the stages can't be loaded", async () => {
    listMilestones.mockRejectedValue(new ApiError(0, "Can't reach the server."));
    await render(<GrowthStages plantingId="p-1" canMark />);
    await act(async () => {});

    expect(screen.getByText("Can't reach the server.")).toBeTruthy();

    listMilestones.mockResolvedValue(stages());
    await fireEvent.press(screen.getByRole("button", { name: /try again/i }));

    expect(await screen.findByText("True leaves")).toBeTruthy();
  });
});
