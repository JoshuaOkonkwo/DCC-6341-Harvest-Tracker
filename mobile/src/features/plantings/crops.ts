// Common home, school, and market garden crops, offered as suggestions while the crop is typed.
// Anything else can still be typed: the crop is plain text (see docs/data-model.md).
export const COMMON_CROPS = [
  "Tomato",
  "Pepper",
  "Lettuce",
  "Kale",
  "Spinach",
  "Basil",
  "Carrot",
  "Beet",
  "Radish",
  "Bean",
  "Pea",
  "Cucumber",
  "Squash",
  "Zucchini",
  "Pumpkin",
  "Onion",
  "Garlic",
  "Potato",
  "Sweet potato",
  "Strawberry",
  "Corn",
  "Broccoli",
  "Cabbage",
  "Cauliflower",
  "Chard",
  "Arugula",
  "Cilantro",
  "Parsley",
  "Melon",
  "Eggplant",
  "Okra",
  "Collards",
] as const;

// The crops that match what has been typed, ignoring capitals: those that start with it first,
// then those that contain it. A crop typed out in full isn't suggested back.
export function cropSuggestions(text: string, limit = 5): string[] {
  const typed = text.trim().toLocaleLowerCase();
  if (typed === "") return [];
  const others = COMMON_CROPS.filter((crop) => crop.toLocaleLowerCase() !== typed);
  const starting = others.filter((crop) => crop.toLocaleLowerCase().startsWith(typed));
  const containing = others.filter(
    (crop) =>
      !crop.toLocaleLowerCase().startsWith(typed) && crop.toLocaleLowerCase().includes(typed),
  );
  return [...starting, ...containing].slice(0, limit);
}
