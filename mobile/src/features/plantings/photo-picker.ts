import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";

export type PhotoMediaType = "image/jpeg" | "image/png";

// A photo chosen on this device, not yet uploaded.
export type PickedPhoto = {
  uri: string;
  filename: string;
  mediaType: PhotoMediaType;
  byteSize: number;
};

// The API's default limit (PHOTO_MAX_BYTES in the backend). The API checks again.
const MAX_BYTES = 10 * 1024 * 1024;

const EXTENSIONS: Record<PhotoMediaType, string> = { "image/jpeg": "jpg", "image/png": "png" };

// Photos can reveal a home location (docs/security.md), so the app never asks for their EXIF data.
const OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ["images"],
  exif: false,
  quality: 0.8,
};

function isPhotoMediaType(type: string | undefined): type is PhotoMediaType {
  return type === "image/jpeg" || type === "image/png";
}

function toPickedPhoto(asset: ImagePicker.ImagePickerAsset): PickedPhoto {
  if (!isPhotoMediaType(asset.mimeType)) throw new Error("Choose a JPEG or PNG photo.");
  const byteSize = new File(asset.uri).size;
  if (byteSize === 0) throw new Error("That photo couldn't be read. Try another one.");
  if (byteSize > MAX_BYTES) throw new Error("Choose a photo of 10 MB or less.");
  return {
    uri: asset.uri,
    filename: asset.fileName ?? `photo.${EXTENSIONS[asset.mimeType]}`,
    mediaType: asset.mimeType,
    byteSize,
  };
}

// undefined if the person changed their mind.
function fromResult(result: ImagePicker.ImagePickerResult) {
  if (result.canceled) return undefined;
  const [asset] = result.assets;
  return asset ? toPickedPhoto(asset) : undefined;
}

export async function choosePhoto() {
  return fromResult(await ImagePicker.launchImageLibraryAsync(OPTIONS));
}

export async function takePhoto() {
  const { granted } = await ImagePicker.requestCameraPermissionsAsync();
  if (!granted) throw new Error("Allow camera access in Settings to take a photo.");
  return fromResult(await ImagePicker.launchCameraAsync(OPTIONS));
}

// Several photos at once, up to `limit`, in the order they were chosen. Empty if the person changed
// their mind. Android and iOS 14+ honor the limit; it's checked here too.
export async function choosePhotos(limit: number) {
  const result = await ImagePicker.launchImageLibraryAsync({
    ...OPTIONS,
    allowsMultipleSelection: true,
    selectionLimit: limit,
    orderedSelection: true,
  });
  if (result.canceled) return [];
  return result.assets.slice(0, limit).map(toPickedPhoto);
}
