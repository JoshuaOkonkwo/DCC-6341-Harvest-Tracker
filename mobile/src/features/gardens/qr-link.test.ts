import { bedQrLink, parseBedQrLink } from "./qr-link";

describe("parseBedQrLink", () => {
  it("reads the bed back out of a label's link", () => {
    expect(parseBedQrLink(bedQrLink("7f3c2a10-1b2c-4d5e-8f90-123456789abc"))).toBe(
      "7f3c2a10-1b2c-4d5e-8f90-123456789abc",
    );
  });

  it("undoes the encoding of an identifier", () => {
    expect(parseBedQrLink(bedQrLink("a/b?c"))).toBe("a/b?c");
  });

  it.each([
    ["a web address", "https://example.com/beds/qr/7f3c2a10"],
    ["another app's link", "otherapp://beds/qr/7f3c2a10"],
    ["another kind of link of ours", "harvesttracker-d6ht://gardens/7f3c2a10"],
    ["a link with no bed", "harvesttracker-d6ht://beds/qr/"],
    ["a link with more after the bed", "harvesttracker-d6ht://beds/qr/7f3c2a10/edit"],
    ["broken encoding", "harvesttracker-d6ht://beds/qr/%E0%A4%A"],
    ["plain text", "Tomatoes, row 3"],
  ])("refuses %s", (_name, scanned) => {
    expect(parseBedQrLink(scanned)).toBeUndefined();
  });
});

describe("bedQrLink", () => {
  // Printed labels depend on this exact format. If this test fails, old labels stop working.
  it("keeps the format printed labels depend on", () => {
    expect(bedQrLink("7f3c2a10-1b2c-4d5e-8f90-123456789abc")).toBe(
      "harvesttracker-d6ht://beds/qr/7f3c2a10-1b2c-4d5e-8f90-123456789abc",
    );
  });

  it("gives the same link every time for the same bed", () => {
    expect(bedQrLink("qr-1")).toBe(bedQrLink("qr-1"));
  });

  it("keeps an identifier from changing the path", () => {
    expect(bedQrLink("a/b?c")).toBe("harvesttracker-d6ht://beds/qr/a%2Fb%3Fc");
  });
});
