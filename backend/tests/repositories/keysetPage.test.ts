import { describe, expect, it } from "vitest";
import { toPage } from "../../src/repositories/keysetPage.js";

const row = (id: string) => ({
  id,
  name: `Row ${id}`,
  createdAtExact: `2026-10-22 17:00:0${id}+00`,
});

describe("toPage", () => {
  it("returns every row and no cursor when the rows fit on one page", () => {
    const page = toPage([row("1"), row("2")], 5, (r) => r.id);

    expect(page.items.map((r) => r.id)).toEqual(["1", "2"]);
    expect(page.next).toBeNull();
  });

  it("returns exactly one page and a cursor to carry on from when there is more", () => {
    // The query asks for one row more than the limit, to find out whether there is another page.
    const page = toPage([row("1"), row("2"), row("3")], 2, (r) => r.id);

    expect(page.items.map((r) => r.id)).toEqual(["1", "2"]);
    expect(page.next).toEqual({ createdAt: "2026-10-22 17:00:02+00", id: "2" });
  });

  it("keeps the exact timestamp text out of the rows it returns", () => {
    const page = toPage([row("1")], 5, (r) => r.id);

    expect(page.items[0]).toEqual({ id: "1", name: "Row 1" });
  });

  it("handles an empty result", () => {
    expect(toPage([], 5, (r: ReturnType<typeof row>) => r.id)).toEqual({ items: [], next: null });
  });
});
