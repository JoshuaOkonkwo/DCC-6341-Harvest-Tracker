import { clampOffset, clampZoom, coverScale, cropRect, MAX_ZOOM, zoomAbout } from "./crop";

// A landscape phone photo, and the banner's 1.9 : 1 frame on a 380-point-wide screen.
const photo = { width: 4000, height: 3000 };
const banner = { width: 380, height: 200 };
const logo = { width: 300, height: 300 };

describe("coverScale", () => {
  it("scales the picture so it just covers the frame", () => {
    expect(coverScale(photo, banner)).toBeCloseTo(0.095);
    expect(coverScale(photo, logo)).toBeCloseTo(0.1);
  });
});

describe("clampZoom", () => {
  it("never zooms out past covering the frame, or in past the limit", () => {
    expect(clampZoom(0.5)).toBe(1);
    expect(clampZoom(2)).toBe(2);
    expect(clampZoom(10)).toBe(MAX_ZOOM);
  });
});

describe("clampOffset", () => {
  it("stops the picture before its edge comes into the frame", () => {
    // At zoom 1 the photo is 380 × 285 on screen: no room sideways, 42.5 up or down.
    expect(clampOffset({ x: 50, y: 100 }, photo, banner, 1)).toEqual({ x: 0, y: 42.5 });
    expect(clampOffset({ x: -50, y: -100 }, photo, banner, 1)).toEqual({ x: -0, y: -42.5 });
  });

  it("allows more room once zoomed in", () => {
    expect(clampOffset({ x: 100, y: 0 }, photo, banner, 2)).toEqual({ x: 100, y: 0 });
  });
});

describe("cropRect", () => {
  it("takes the middle of the picture when it hasn't moved", () => {
    expect(cropRect(photo, logo, 1, { x: 0, y: 0 })).toEqual({
      originX: 500,
      originY: 0,
      width: 3000,
      height: 3000,
    });
  });

  it("takes less of the picture when zoomed in", () => {
    expect(cropRect(photo, logo, 2, { x: 0, y: 0 })).toEqual({
      originX: 1250,
      originY: 750,
      width: 1500,
      height: 1500,
    });
  });

  it("takes from the top when the picture is moved down as far as it goes", () => {
    const offset = clampOffset({ x: 0, y: 1000 }, photo, banner, 1);

    expect(cropRect(photo, banner, 1, offset)).toEqual({
      originX: 0,
      originY: 0,
      width: 4000,
      height: 2105,
    });
  });

  it("never reaches outside the picture", () => {
    const rect = cropRect(photo, banner, 1, { x: 0, y: -10_000 });

    expect(rect.originY + rect.height).toBeLessThanOrEqual(photo.height);
  });
});

describe("zoomAbout", () => {
  it("keeps the point under the fingers where it is", () => {
    // Zooming 1 → 2 around a point 100 right of centre moves the picture 100 left.
    expect(zoomAbout({ x: 0, y: 0 }, { x: 100, y: 0 }, 1, 2)).toEqual({ x: -100, y: 0 });
  });

  it("doesn't move the picture when zooming around its centre", () => {
    expect(zoomAbout({ x: 30, y: -20 }, { x: 30, y: -20 }, 1, 3)).toEqual({ x: 30, y: -20 });
  });
});
