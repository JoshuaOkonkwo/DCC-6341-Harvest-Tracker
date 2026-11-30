// The arithmetic behind cropping a picture to a frame by moving and zooming it. The picture starts
// just covering the frame (no gaps), centred, and can be zoomed in up to MAX_ZOOM. It can never be
// moved or zoomed out so far that the frame shows past its edges.

export const MAX_ZOOM = 4;

type Size = { width: number; height: number };

// How much the picture is scaled to just cover the frame at zoom 1.
export function coverScale(image: Size, frame: Size) {
  "worklet";
  return Math.max(frame.width / image.width, frame.height / image.height);
}

export function clampZoom(zoom: number) {
  "worklet";
  return Math.min(MAX_ZOOM, Math.max(1, zoom));
}

// How far the picture's centre may move from the frame's centre, in each direction, at this zoom.
export function maxOffset(image: Size, frame: Size, zoom: number) {
  "worklet";
  const scale = coverScale(image, frame) * zoom;
  return {
    x: Math.max(0, (image.width * scale - frame.width) / 2),
    y: Math.max(0, (image.height * scale - frame.height) / 2),
  };
}

export function clampOffset(
  offset: { x: number; y: number },
  image: Size,
  frame: Size,
  zoom: number,
) {
  "worklet";
  const limit = maxOffset(image, frame, zoom);
  return {
    x: Math.min(limit.x, Math.max(-limit.x, offset.x)),
    y: Math.min(limit.y, Math.max(-limit.y, offset.y)),
  };
}

// The part of the picture inside the frame, in the picture's own pixels, as the image manipulator
// takes it: whole pixels, never outside the picture.
export function cropRect(image: Size, frame: Size, zoom: number, offset: { x: number; y: number }) {
  const scale = coverScale(image, frame) * zoom;
  const width = Math.min(image.width, Math.round(frame.width / scale));
  const height = Math.min(image.height, Math.round(frame.height / scale));
  const originX = Math.round(image.width / 2 - (frame.width / 2 + offset.x) / scale);
  const originY = Math.round(image.height / 2 - (frame.height / 2 + offset.y) / scale);
  return {
    originX: Math.min(image.width - width, Math.max(0, originX)),
    originY: Math.min(image.height - height, Math.max(0, originY)),
    width,
    height,
  };
}

// Where the picture's centre moves when it's zoomed from one zoom to another around a point (the
// fingers of a pinch), so the part of the picture under that point stays under it. Both the point
// and the offsets are measured from the frame's centre.
export function zoomAbout(
  offset: { x: number; y: number },
  focal: { x: number; y: number },
  fromZoom: number,
  toZoom: number,
) {
  "worklet";
  const ratio = toZoom / fromZoom;
  return {
    x: focal.x - (focal.x - offset.x) * ratio,
    y: focal.y - (focal.y - offset.y) * ratio,
  };
}
