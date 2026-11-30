import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";

import { filenameFor, prepareForUpload, type UploadImageType } from "@/lib/upload-image";

export type PhotoMediaType = UploadImageType;

// A photo chosen on this device, not yet uploaded.
export type PickedPhoto = {
  uri: string;
  filename: string;
  mediaType: PhotoMediaType;
  byteSize: number;
};

// The API's default limit (PHOTO_MAX_BYTES in the backend). The API checks again.
const MAX_BYTES = 10 * 1024 * 1024;

// Photos can reveal a home location (docs/security.md), so the app never asks for their EXIF data.
const OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ["images"],
  exif: false,
  quality: 0.8,
};

// The photo as it will be uploaded: shrunk if it's large, and turned into a JPEG if it's another
// type, such as an iPhone's HEIC (see lib/upload-image.ts). The size limit applies to the result.
async function toPickedPhoto(asset: ImagePicker.ImagePickerAsset): Promise<PickedPhoto> {
  const { uri, mediaType } = await prepareForUpload(asset);
  const byteSize = new File(uri).size;
  if (byteSize === 0) throw new Error("That photo couldn't be read. Try another one.");
  if (byteSize > MAX_BYTES) throw new Error("Choose a photo of 10 MB or less.");
  return { uri, filename: filenameFor(asset.fileName, mediaType), mediaType, byteSize };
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
  // One at a time, so several large photos aren't all being shrunk in memory at once.
  const photos: PickedPhoto[] = [];
  for (const asset of result.assets.slice(0, limit)) photos.push(await toPickedPhoto(asset));
  return photos;
}
