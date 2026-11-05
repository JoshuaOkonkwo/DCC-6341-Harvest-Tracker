import { randomInt } from "node:crypto";

// No 0, O, 1, or I, which are easy to mix up when a code is typed by hand.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const TOKEN_LENGTH = 10;

// About 50 bits of randomness. Redemption must be rate limited, because a code this short could be
// guessed by a client that tries enough of them.
export function generateInviteToken() {
  let token = "";
  for (let i = 0; i < TOKEN_LENGTH; i++) {
    token += ALPHABET[randomInt(ALPHABET.length)];
  }
  return token;
}

// A code as it is stored, however it was typed: people add spaces and dashes and use lowercase.
export function normalizeInviteToken(typed: string) {
  return typed.replace(/[\s-]/g, "").toUpperCase();
}
