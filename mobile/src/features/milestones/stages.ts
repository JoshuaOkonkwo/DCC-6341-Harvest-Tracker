import type { GrowthStage } from "./types";

// How each growth stage reads, its congratulation (docs/design/user-flows.md, Growth stages), and,
// for the ones that follow the planting, how they're reached. The messages for Sprouted, True
// leaves, and First harvest are the client's own.
export const STAGES: Record<GrowthStage, { label: string; message: string; reachedBy?: string }> = {
  planted: {
    label: "Planted",
    message: "Your garden journey begins! Your plant is in the ground.",
    reachedBy: "Reached when the planting is added.",
  },
  sprouted: { label: "Sprouted", message: "It's growing! Your first sprout has emerged!" },
  true_leaves: {
    label: "True leaves",
    message: "Look at those leaves! Your plant is growing stronger!",
  },
  growing: { label: "Growing", message: "Your plant is settling in and growing strong!" },
  flowering: { label: "Flowering", message: "Flowers are blooming! Fruit may be on the way." },
  fruiting: { label: "Fruiting", message: "Fruit is forming! Keep up the great care." },
  first_harvest: {
    label: "First harvest",
    message: "You did it! Your hard work has produced a harvest!",
    reachedBy: "Reached when the first harvest is recorded.",
  },
  continued_harvest: {
    label: "Continued harvest",
    message: "Another harvest! Your plant keeps on giving.",
    reachedBy: "Reached when a second harvest is recorded.",
  },
  crop_completed: {
    label: "Crop completed",
    message: "What a season! You grew this plant from start to finish.",
    reachedBy: "Reached when the planting is marked as finished.",
  },
};

// "Apr 2, 2026", in the person's own time zone: when they saw the stage.
export function formatReachedAt(reachedAt: string) {
  return new Date(reachedAt).toLocaleDateString("en-US", { dateStyle: "medium" });
}

// The moment to send for a stage reached on a day: noon of that day in the person's own time zone,
// so stages marked on the same day share a time and can be marked in any order. The API refuses the
// future, so a stage marked this morning is dated now.
export function reachedAtFrom(day: string, now = new Date()) {
  const [year, month, date] = day.split("-").map(Number);
  const noon = new Date(year!, month! - 1, date!, 12);
  return (noon > now ? now : noon).toISOString();
}
