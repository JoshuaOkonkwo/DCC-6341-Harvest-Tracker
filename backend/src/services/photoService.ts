import { randomUUID } from "node:crypto";
import { httpError } from "../lib/httpError.js";
import {
  PHOTO_BUCKET,
  createPhotoUploadUrl,
  createPhotoViewUrls,
  findUploadedPhoto,
  plantingFolder,
  removePhotoFiles,
} from "../lib/photoStorage.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import {
  countPhotosOfPlanting,
  findPhotoDetails,
  insertPhoto,
  listPhotosOfPlanting,
  removePhoto,
} from "../repositories/photoRepository.js";
import { lockPlanting } from "../repositories/plantingRepository.js";
import {
  findStoredFile,
  insertStoredFile,
  removeStoredFiles,
  storedFileHasPhoto,
} from "../repositories/storedFileRepository.js";
import { config } from "../config.js";
import { requireGardenCapability } from "./gardenAccess.js";
import { requirePlantingCapability } from "./plantingService.js";

export type PhotoMediaType = "image/jpeg" | "image/png";

const FILE_EXTENSIONS: Record<PhotoMediaType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
};

const PHOTO_NOT_FOUND = "Photo not found.";
const UPLOAD_NOT_FOUND = "Photo upload not found.";

const UPLOAD_DENIED = "You do not have permission to add photos to this planting.";

// Step 1 of adding a photo: records the pending file and returns a link to upload it to.
export async function startPhotoUpload(
  userId: string,
  plantingId: string,
  input: { filename: string; mediaType: PhotoMediaType; byteSize: number },
) {
  const objectKey = `${plantingFolder(plantingId)}${randomUUID()}.${FILE_EXTENSIONS[input.mediaType]}`;
  return inTransaction(async (tx) => {
    await requirePlantingCapability(tx, {
      plantingId,
      userId,
      capability: "upload_photo",
      denied: UPLOAD_DENIED,
    });
    const file = await insertStoredFile(tx, {
      storageBucket: PHOTO_BUCKET,
      storageObjectKey: objectKey,
      originalFilename: input.filename,
      mediaType: input.mediaType,
      byteSize: input.byteSize,
      uploadedByUserId: userId,
    });
    return { storedFileId: file.id, uploadUrl: await createPhotoUploadUrl(objectKey) };
  });
}

export const PHOTO_ALREADY_ADDED = "This photo has already been added.";

// The most photos a planting can have of its own. Its observations' and harvests' photos don't
// count; each of those has its own limit of 10.
export const MAX_PLANTING_PHOTOS = 50;
export const PLANTING_PHOTOS_FULL = `This planting already has ${MAX_PLANTING_PHOTOS} photos, the most it can have. Delete one to add another.`;

type PendingFile = NonNullable<Awaited<ReturnType<typeof findStoredFile>>>;

// A pending upload this person may attach to this planting, or one of its observations. Only the
// person who started an upload can use it, and only for the planting it was started for; anyone
// else is told it doesn't exist. The caller has already checked the person may add photos.
export async function findAttachableFile(
  tx: Executor,
  request: { userId: string; plantingId: string; storedFileId: string },
) {
  const found = await findStoredFile(tx, request.storedFileId);
  if (
    !found ||
    found.uploadedByUserId !== request.userId ||
    !found.storageObjectKey.startsWith(plantingFolder(request.plantingId))
  ) {
    throw httpError(404, UPLOAD_NOT_FOUND);
  }
  if (await storedFileHasPhoto(tx, found.id)) throw httpError(409, PHOTO_ALREADY_ADDED);
  return found;
}

// Checks the file has arrived in Storage and is what was promised. Called outside a transaction,
// since it asks Storage. A file that isn't what was promised is removed, so it can't be used or take
// up space.
export async function requireUploadedAsPromised(file: PendingFile) {
  const uploaded = await findUploadedPhoto(file.storageObjectKey);
  if (!uploaded) throw httpError(409, "The photo hasn't finished uploading.");

  const matches =
    uploaded.byteSize === file.byteSize &&
    uploaded.mediaType === file.mediaType &&
    file.byteSize <= config.PHOTO_MAX_BYTES;
  if (!matches) {
    await removePhotoFiles([file.storageObjectKey]);
    await inTransaction((tx) => removeStoredFiles(tx, [file.id]));
    throw httpError(400, "The uploaded file doesn't match the photo's details.");
  }
}

// Swaps where each photo's file is stored for a new link to view it. Links aren't kept, so a client
// asks again once one has expired. A file Storage can't find gets a null url.
export async function withViewUrls<T extends { storageObjectKey: string }>(photos: T[]) {
  const urls = await createPhotoViewUrls(photos.map((item) => item.storageObjectKey));
  return photos.map(({ storageObjectKey, ...item }) => ({
    ...item,
    url: urls.get(storageObjectKey) ?? null,
  }));
}

// Step 3 of adding a photo, after the file is uploaded: checks the file is what was promised and
// attaches it.
export async function attachPhoto(
  userId: string,
  plantingId: string,
  input: { storedFileId: string; caption?: string },
) {
  const file = await inTransaction(async (tx) => {
    await requirePlantingCapability(tx, {
      plantingId,
      userId,
      capability: "upload_photo",
      denied: UPLOAD_DENIED,
    });
    return findAttachableFile(tx, { userId, plantingId, storedFileId: input.storedFileId });
  });

  await requireUploadedAsPromised(file);

  // The planting is locked while its photos are counted, so two photos attached at once can't both
  // take the last place. The count is only checked here: starting an upload doesn't say whether the
  // file is for the planting or one of its observations or harvests.
  return inTransaction(async (tx) => {
    await lockPlanting(tx, plantingId);
    if ((await countPhotosOfPlanting(tx, plantingId)) >= MAX_PLANTING_PHOTOS) {
      throw httpError(409, PLANTING_PHOTOS_FULL);
    }
    const created = await insertPhoto(tx, {
      storedFileId: file.id,
      plantingId,
      caption: input.caption,
    });
    if (!created) throw httpError(409, PHOTO_ALREADY_ADDED);
    return created;
  });
}

// A planting's photos, each with a new link to view it. Links aren't kept, so a client asks again
// once one has expired.
export async function listPhotos(
  userId: string,
  plantingId: string,
  page: { limit: number; after?: PageCursor },
) {
  const found = await inTransaction(async (tx) => {
    await requirePlantingCapability(tx, {
      plantingId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this planting.",
    });
    return listPhotosOfPlanting(tx, plantingId, page);
  });
  return { items: await withViewUrls(found.items), next: found.next };
}

// Whoever can edit plantings may delete a photo, and so may the person who added it, since a role
// that can add photos may not be able to edit plantings. The file goes last: if Storage fails, the
// transaction undoes the rest, so the photo isn't left pointing at nothing.
export async function deletePhoto(userId: string, photoId: string) {
  return inTransaction(async (tx) => {
    const found = await findPhotoDetails(tx, photoId);
    if (!found) throw httpError(404, PHOTO_NOT_FOUND);
    const { capabilities } = await requireGardenCapability(tx, {
      gardenId: found.gardenId,
      userId,
      capability: "view",
      denied: "You do not have permission to see this photo.",
      notFound: PHOTO_NOT_FOUND,
    });
    if (!capabilities.includes("edit_planting") && found.uploadedByUserId !== userId) {
      throw httpError(403, "You do not have permission to delete this photo.");
    }
    await removePhoto(tx, found.id);
    await removeStoredFiles(tx, [found.storedFileId]);
    await removePhotoFiles([found.storageObjectKey]);
  });
}
