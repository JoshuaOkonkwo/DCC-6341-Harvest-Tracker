import { validateComposer, canAddLink, linksToSend, newLinkTargets } from "./composer-form";
import { linkDetail, linkTitle, lockedLabel, postedWhen } from "./format";
import type { OpenLink } from "./types";

const NOW = new Date(2026, 11, 1, 15, 0);

describe("postedWhen", () => {
  it("says how long ago, then the day", () => {
    expect(postedWhen(new Date(2026, 11, 1, 14, 59, 30).toISOString(), NOW)).toBe("Just now");
    expect(postedWhen(new Date(2026, 11, 1, 14, 48).toISOString(), NOW)).toBe("12 min ago");
    expect(postedWhen(new Date(2026, 11, 1, 11, 0).toISOString(), NOW)).toBe("4 hr ago");
    expect(postedWhen(new Date(2026, 10, 30, 23, 0).toISOString(), NOW)).toBe("Yesterday");
    expect(postedWhen(new Date(2026, 10, 20, 9, 0).toISOString(), NOW)).toBe("Nov 20");
    expect(postedWhen(new Date(2025, 10, 20, 9, 0).toISOString(), NOW)).toBe("Nov 20, 2025");
  });
});

describe("links", () => {
  const harvest: OpenLink = {
    id: "l-1",
    kind: "harvest",
    locked: false,
    recordId: "h-1",
    plantingId: "p-1",
    cropName: "Tomato",
    variety: null,
    bedName: "Bed A",
    gardenName: "School garden",
    date: new Date(2026, 10, 30, 12).toISOString(),
    yieldQuantity: "2.5",
    yieldUnit: "kg",
  };

  it("names the record and where it is", () => {
    expect(linkTitle(harvest)).toBe("Harvest of Tomato, 2.5 kg");
    expect(linkTitle({ ...harvest, kind: "planting", variety: "Roma" })).toBe("Tomato (Roma)");
    expect(linkTitle({ ...harvest, kind: "observation" })).toBe("Observation of Tomato");
    expect(linkDetail(harvest)).toBe("Bed A, School garden, Nov 30");
  });

  it("says only the kind of a locked one", () => {
    expect(lockedLabel("observation")).toBe("Observation in a garden you can't see");
  });
});

describe("the composer", () => {
  const link = (id: string) => ({
    key: id,
    target: { kind: "planting" as const, id },
    title: id,
  });

  it("needs text, and keeps to the limits", () => {
    expect(validateComposer({ body: "   ", photos: [], links: [] })).toBe(
      "Write something to post.",
    );
    expect(validateComposer({ body: "Hi", photos: [], links: [] })).toBeUndefined();
    expect(
      validateComposer({ body: "Hi", photos: [], links: ["1", "2", "3", "4"].map(link) }),
    ).toBe("Link up to 3 records.");
  });

  it("doesn't add a fourth link, or the same record twice", () => {
    expect(canAddLink([link("a")], { kind: "planting", id: "a" })).toBe(false);
    expect(canAddLink([link("a")], { kind: "harvest", id: "a" })).toBe(true);
    expect(canAddLink(["a", "b", "c"].map(link), { kind: "planting", id: "d" })).toBe(false);
  });

  it("keeps saved links by their id, locked ones included, and sends new ones by record", () => {
    expect(
      linksToSend([
        { ...link("a"), savedId: "saved-a" },
        { key: "x", savedId: "saved-x", target: null, title: "locked" },
        link("b"),
      ]),
    ).toEqual([{ linkId: "saved-a" }, { linkId: "saved-x" }, { kind: "planting", id: "b" }]);
  });

  it("writes a new post's links by record", () => {
    expect(newLinkTargets([link("a"), link("b")])).toEqual([
      { kind: "planting", id: "a" },
      { kind: "planting", id: "b" },
    ]);
  });
});
