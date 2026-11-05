import { inviteLink, invitePath, readInviteCode } from "./invite-link";

describe("inviteLink", () => {
  // Links that have been shared depend on this exact format.
  it("keeps the format shared links depend on", () => {
    expect(inviteLink("ABCDEFGH23")).toBe("harvesttracker-d6ht://invites/ABCDEFGH23");
  });

  it("keeps a code from changing the path", () => {
    expect(invitePath("a/b?c")).toBe("/invites/a%2Fb%3Fc");
  });
});

describe("readInviteCode", () => {
  it.each([
    ["ABCDEFGH23", "ABCDEFGH23"],
    ["abcdefgh23", "ABCDEFGH23"],
    ["  ABCDE FGH23 ", "ABCDEFGH23"],
    ["abcde-fgh23", "ABCDEFGH23"],
    ["harvesttracker-d6ht://invites/ABCDEFGH23", "ABCDEFGH23"],
    ["   ", ""],
  ])("reads %j", (typed, code) => {
    expect(readInviteCode(typed)).toBe(code);
  });
});
