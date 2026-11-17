import type { InviteExpiry } from "./types";

// How long a new invite lasts. Organization and class invites offer the same choices.
export const EXPIRY_OPTIONS: { value: InviteExpiry; label: string }[] = [
  { value: "1d", label: "1 day" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "never", label: "Never" },
];

type MaxUses = { value: number | undefined } | { error: string };

// "Uses allowed" is optional: empty means unlimited. Otherwise it must be a whole number of 1 or more.
export function parseMaxUses(text: string): MaxUses {
  const trimmed = text.trim();
  if (trimmed === "") return { value: undefined };
  if (!/^\d+$/.test(trimmed) || Number(trimmed) < 1) {
    return { error: "Use a whole number of 1 or more." };
  }
  return { value: Number(trimmed) };
}
