import { bedQrLink } from "./qr-link";

describe("bedQrLink", () => {
  // Printed labels depend on this exact format. If this test fails, old labels stop working.
  it("keeps the format printed labels depend on", () => {
    expect(bedQrLink("7f3c2a10-1b2c-4d5e-8f90-123456789abc")).toBe(
      "harvesttracker://beds/qr/7f3c2a10-1b2c-4d5e-8f90-123456789abc",
    );
  });

  it("gives the same link every time for the same bed", () => {
    expect(bedQrLink("qr-1")).toBe(bedQrLink("qr-1"));
  });

  it("keeps an identifier from changing the path", () => {
    expect(bedQrLink("a/b?c")).toBe("harvesttracker://beds/qr/a%2Fb%3Fc");
  });
});
