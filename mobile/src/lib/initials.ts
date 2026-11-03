// What stands for a name when there's no picture: the first letter of its first two words, or of
// its only word, in capitals. "Maple Community Garden Club" is "MC". Characters outside the basic
// plane, such as most emoji, are kept whole.
export function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = (word: string) => Array.from(word)[0] ?? "";
  if (words.length === 0) return "?";
  return words.slice(0, 2).map(first).join("").toLocaleUpperCase();
}
