import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

// The image types the API takes.
export type UploadImageType = "image/jpeg" | "image/png";

// The longest side a photo is uploaded at. A phone camera's 4000 px or so is far more than any
// screen in the app shows, and shrinking keeps uploads small and quick to load.
export const MAX_SIDE = 2048;

// How much a JPEG this app writes is compressed: 1 is none.
const JPEG_QUALITY = 0.8;

const UNREADABLE = "That photo couldn't be read. Try another one.";

type Source = {
  uri: string;
  // 0 when the system didn't say.
  width: number;
  height: number;
  mimeType?: string | null;
};

export function isUploadImageType(type: string | null | undefined): type is UploadImageType {
  return type === "image/jpeg" || type === "image/png";
}

// The resize that brings the longest side down to MAX_SIDE, keeping the shape. Undefined when the
// image already fits.
export function shrinkTo(width: number, height: number) {
  if (Math.max(width, height) <= MAX_SIDE) return undefined;
  return width >= height ? { width: MAX_SIDE, height: null } : { width: null, height: MAX_SIDE };
}

// A picked image made ready to upload, changed only when it has to be:
// - a JPEG or PNG no bigger than MAX_SIDE goes up as it is;
// - a bigger one is shrunk to fit, keeping its type;
// - anything else (HEIC, HEIF, WebP, ...) becomes a JPEG, shrunk too if needed.
export async function prepareForUpload(
  source: Source,
): Promise<{ uri: string; mediaType: UploadImageType }> {
  const keepType = isUploadImageType(source.mimeType) ? source.mimeType : undefined;
  const known = source.width > 0 && source.height > 0;
  if (keepType && known && !shrinkTo(source.width, source.height)) {
    return { uri: source.uri, mediaType: keepType };
  }

  try {
    let image = await resized(
      source.uri,
      known ? shrinkTo(source.width, source.height) : undefined,
    );
    // The system didn't give the size, so it's only known now.
    const late = known ? undefined : shrinkTo(image.width, image.height);
    if (late) image = await resized(source.uri, late);

    const mediaType = keepType ?? "image/jpeg";
    const saved = await image.saveAsync(
      mediaType === "image/png"
        ? { format: SaveFormat.PNG }
        : { format: SaveFormat.JPEG, compress: JPEG_QUALITY },
    );
    return { uri: saved.uri, mediaType };
  } catch {
    throw new Error(UNREADABLE);
  }
}

function resized(uri: string, size: ReturnType<typeof shrinkTo>) {
  const context = ImageManipulator.manipulate(uri);
  if (size) context.resize(size);
  return context.renderAsync();
}

// A filename that matches the type the file now has: "IMG_1.HEIC" becomes "IMG_1.jpg".
export function filenameFor(name: string | null | undefined, mediaType: UploadImageType) {
  const extension = mediaType === "image/png" ? "png" : "jpg";
  if (!name) return `photo.${extension}`;
  const base = name.replace(/\.[^.]*$/, "");
  return `${base || "photo"}.${extension}`;
}
