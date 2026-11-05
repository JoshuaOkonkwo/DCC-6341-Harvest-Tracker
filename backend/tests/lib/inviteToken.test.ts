import { describe, expect, it } from "vitest";
import { generateInviteToken, normalizeInviteToken } from "../../src/lib/inviteToken.js";

describe("generateInviteToken", () => {
  it("makes 10-character codes without characters that are easy to mix up", () => {
    const tokens = Array.from({ length: 500 }, () => generateInviteToken());

    for (const token of tokens) {
      // No 0, O, 1, or I.
      expect(token).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);
    }
  });

  it("does not repeat itself", () => {
    const tokens = new Set(Array.from({ length: 500 }, () => generateInviteToken()));

    expect(tokens.size).toBe(500);
  });
});

describe("normalizeInviteToken", () => {
  it.each([
    ["abcdefgh23", "ABCDEFGH23"],
    ["  ABCDE FGH23 ", "ABCDEFGH23"],
    ["abcde-fgh23", "ABCDEFGH23"],
    ["ABCDEFGH23", "ABCDEFGH23"],
  ])("reads %j as the stored code", (typed, stored) => {
    expect(normalizeInviteToken(typed)).toBe(stored);
  });
});
