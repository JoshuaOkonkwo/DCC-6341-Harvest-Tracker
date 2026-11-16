// A class's card colours. The API keeps the same keys (backend/src/lib/fieldRules.ts). Each colour
// keeps white text at a contrast of 4.5:1 or better.
export const CLASSROOM_COLORS = {
  green: { label: "Green", color: "#3F7B59" },
  teal: { label: "Teal", color: "#2C6B6E" },
  blue: { label: "Blue", color: "#365D8C" },
  indigo: { label: "Indigo", color: "#4A4D8A" },
  plum: { label: "Plum", color: "#6B4573" },
  rose: { label: "Rose", color: "#8C4558" },
  amber: { label: "Amber", color: "#80561D" },
  slate: { label: "Slate", color: "#4C5A63" },
} as const;

export type ClassroomColor = keyof typeof CLASSROOM_COLORS;

export const COLOR_KEYS = Object.keys(CLASSROOM_COLORS) as ClassroomColor[];

// The colour to paint a class, falling back to green for a key this version of the app doesn't
// know yet.
export function colorOf(key: string) {
  return (
    (CLASSROOM_COLORS as Record<string, { color: string }>)[key]?.color ??
    CLASSROOM_COLORS.green.color
  );
}
