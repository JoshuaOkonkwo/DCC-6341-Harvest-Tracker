import { reachedAtFrom, STAGES } from "./stages";

describe("reachedAtFrom", () => {
  it("dates an earlier day at noon, in the person's own time zone", () => {
    const now = new Date(2026, 3, 10, 9, 0);

    expect(reachedAtFrom("2026-04-02", now)).toBe(new Date(2026, 3, 2, 12).toISOString());
  });

  it("dates today at noon once noon has passed, so stages marked today share a time", () => {
    const now = new Date(2026, 3, 10, 15, 30);

    expect(reachedAtFrom("2026-04-10", now)).toBe(new Date(2026, 3, 10, 12).toISOString());
  });

  it("dates this morning now, since the API refuses the future", () => {
    const now = new Date(2026, 3, 10, 8, 15);

    expect(reachedAtFrom("2026-04-10", now)).toBe(now.toISOString());
  });
});

describe("STAGES", () => {
  it("uses the client's own congratulations", () => {
    expect(STAGES.sprouted.message).toBe("It's growing! Your first sprout has emerged!");
    expect(STAGES.true_leaves.message).toBe(
      "Look at those leaves! Your plant is growing stronger!",
    );
    expect(STAGES.first_harvest.message).toBe("You did it! Your hard work has produced a harvest!");
  });

  it("says how each stage that follows the planting is reached", () => {
    const automatic = ["planted", "first_harvest", "continued_harvest", "crop_completed"] as const;

    for (const stage of automatic) expect(STAGES[stage].reachedBy).toBeTruthy();
    expect(STAGES.growing.reachedBy).toBeUndefined();
  });
});
