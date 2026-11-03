import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor, pageQuerySchema } from "../../src/lib/pagination.js";

const cursor = {
  createdAt: "2026-10-22 17:01:34.123456+00",
  id: "0b6f1a52-8c55-4a5e-9d0e-3e6a5d1c9a10",
};

describe("cursors", () => {
  it("round-trip through an opaque string", () => {
    const text = encodeCursor(cursor);

    expect(text).not.toContain(cursor.id);
    expect(decodeCursor(text)).toEqual(cursor);
  });

  it.each([
    ["not base64 json", "%%%"],
    ["json of the wrong shape", Buffer.from(JSON.stringify({ id: 1 })).toString("base64url")],
    [
      "a position that isn't a timestamp",
      Buffer.from(
        JSON.stringify({ createdAt: "yesterday", id: "0b6f1a52-8c55-4a5e-9d0e-3e6a5d1c9a10" }),
      ).toString("base64url"),
    ],
    [
      "an id that isn't a uuid",
      Buffer.from(JSON.stringify({ createdAt: "x", id: "nope" })).toString("base64url"),
    ],
  ])("are rejected with a 400 when they are %s", (_name, text) => {
    expect(() => decodeCursor(text)).toThrowError(expect.objectContaining({ status: 400 }));
  });
});

describe("pageQuerySchema", () => {
  it("defaults the limit and caps it at 100", () => {
    expect(pageQuerySchema.parse({}).limit).toBe(20);
    expect(pageQuerySchema.parse({ limit: "50" }).limit).toBe(50);
    expect(pageQuerySchema.safeParse({ limit: "101" }).success).toBe(false);
    expect(pageQuerySchema.safeParse({ limit: "0" }).success).toBe(false);
    expect(pageQuerySchema.safeParse({ limit: "abc" }).success).toBe(false);
  });
});
