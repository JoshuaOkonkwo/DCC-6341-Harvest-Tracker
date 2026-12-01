import type { GrowthStage } from "./types";

// How each growth stage reads: its name, a one-line description of what to look for (or, for the
// ones that follow the planting, what reaches them), shown until it's reached, and its congratulation
// (docs/design/user-flows.md, Growth stages). The messages for Sprouted, True leaves, and First
// harvest are the client's own.
export const STAGES: Record<GrowthStage, { label: string; description: string; message: string }> =
  {
    planted: {
      label: "Planted",
      description: "Added with the planting",
      message: "Your garden journey begins! Your plant is in the ground.",
    },
    sprouted: {
      label: "Sprouted",
      description: "First shoot breaks through the soil",
      message: "It's growing! Your first sprout has emerged!",
    },
    true_leaves: {
      label: "True leaves",
      description: "First real leaves after the seed leaves",
      message: "Look at those leaves! Your plant is growing stronger!",
    },
    growing: {
      label: "Growing",
      description: "Putting out new stems and leaves",
      message: "Your plant is settling in and growing strong!",
    },
    flowering: {
      label: "Flowering",
      description: "Flowers or buds have opened",
      message: "Flowers are blooming! Fruit may be on the way.",
    },
    fruiting: {
      label: "Fruiting",
      description: "Fruit is starting to form",
      message: "Fruit is forming! Keep up the great care.",
    },
    first_harvest: {
      label: "First harvest",
      description: "Reached by recording a harvest",
      message: "You did it! Your hard work has produced a harvest!",
    },
    continued_harvest: {
      label: "Continued harvest",
      description: "Reached by recording a second harvest",
      message: "Another harvest! Your plant keeps on giving.",
    },
    crop_completed: {
      label: "Crop completed",
      description: "Reached by finishing the planting",
      message: "What a season! You grew this plant from start to finish.",
    },
  };

// Every congratulation comes with confetti; the harvest stages get the big celebration, with
// cannons as well (docs/design/user-flows.md, Growth stages).
export const BIG_CELEBRATIONS: ReadonlySet<GrowthStage> = new Set([
  "first_harvest",
  "continued_harvest",
  "crop_completed",
]);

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
