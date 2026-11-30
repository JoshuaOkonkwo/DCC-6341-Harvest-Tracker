// The colours a class's card or a garden's square can be. The API keeps the same keys
// (backend/src/lib/fieldRules.ts). Each colour keeps white text at a contrast of 4.5:1 or better.
export const CARD_COLORS = {
  green: { label: "Green", color: "#3F7B59" },
  teal: { label: "Teal", color: "#2C6B6E" },
  blue: { label: "Blue", color: "#365D8C" },
  indigo: { label: "Indigo", color: "#4A4D8A" },
  plum: { label: "Plum", color: "#6B4573" },
  rose: { label: "Rose", color: "#8C4558" },
  amber: { label: "Amber", color: "#80561D" },
  slate: { label: "Slate", color: "#4C5A63" },
} as const;

export type CardColor = keyof typeof CARD_COLORS;

export const COLOR_KEYS = Object.keys(CARD_COLORS) as CardColor[];

// The colour to paint a class, falling back to green for a key this version of the app doesn't
// know yet.
export function colorOf(key: string) {
  return (CARD_COLORS as Record<string, { color: string }>)[key]?.color ?? CARD_COLORS.green.color;
}

// A colour worked out from an id, for something nobody has picked a colour for yet, such as a new
// garden: always the same for the same id, and spread across the set so a list looks varied.
export function automaticColor(id: string): CardColor {
  let hash = 0;
  for (const character of id) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return COLOR_KEYS[hash % COLOR_KEYS.length]!;
}

// A stored colour key as one this version of the app knows, or green for any other.
export function knownColor(key: string | undefined | null): CardColor {
  return key && key in CARD_COLORS ? (key as CardColor) : "green";
}
