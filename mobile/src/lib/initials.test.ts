import { initialsOf } from "./initials";

describe("initialsOf", () => {
  it("takes the first letter of the first two words", () => {
    expect(initialsOf("Maple Community Garden Club")).toBe("MC");
  });

  it("takes one letter from a one-word name", () => {
    expect(initialsOf("Sprouts")).toBe("S");
  });

  it("ignores extra spaces and capitalizes", () => {
    expect(initialsOf("  maple   street ")).toBe("MS");
  });

  it("keeps an emoji whole", () => {
    expect(initialsOf("🌱 Growers")).toBe("🌱G");
  });

  it("has a stand-in for an empty name", () => {
    expect(initialsOf("   ")).toBe("?");
  });
});
