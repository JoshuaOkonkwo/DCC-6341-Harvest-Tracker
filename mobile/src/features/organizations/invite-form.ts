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
