import { parseMaxUses } from "./invite-form";

describe("parseMaxUses", () => {
  it("means unlimited when left empty", () => {
    expect(parseMaxUses("")).toEqual({ value: undefined });
    expect(parseMaxUses("   ")).toEqual({ value: undefined });
  });

  it("accepts a whole number of 1 or more, ignoring spaces around it", () => {
    expect(parseMaxUses("5")).toEqual({ value: 5 });
    expect(parseMaxUses(" 12 ")).toEqual({ value: 12 });
  });

  it.each(["0", "-1", "1.5", "abc", "1e3", "5 people"])(
    "explains that %p isn't allowed",
    (text) => {
      expect(parseMaxUses(text)).toEqual({ error: "Use a whole number of 1 or more." });
    },
  );
});
