import { randomUUID } from "node:crypto";
import { httpError } from "../lib/httpError.js";
import {
  PHOTO_BUCKET,
  createPhotoUploadUrl,
  createPhotoViewUrls,
  findUploadedPhoto,
  removePhotoFiles,
} from "../lib/photoStorage.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import {
  findPhotoDetails,
  findPlantingGarden,
  insertPhoto,
  listPhotosOfPlanting,
  removePhoto,
} from "../repositories/photoRepository.js";
import {
  findStoredFile,
  insertStoredFile,
  removeStoredFiles,
  storedFileHasPhoto,
} from "../repositories/storedFileRepository.js";
import { config } from "../config.js";
import { requireGardenCapability } from "./gardenAccess.js";

export type PhotoMediaType = "image/jpeg" | "image/png";

const FILE_EXTENSIONS: Record<PhotoMediaType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
};

const PLANTING_NOT_FOUND = "Planting not found.";
const PHOTO_NOT_FOUND = "Photo not found.";
const UPLOAD_NOT_FOUND = "Photo upload not found.";

// A photo's file lives under its planting, so a file can't be attached to a different one.
function plantingFolder(plantingId: string) {
  return `plantings/${plantingId}/`;
}

// Checks the caller holds the capability on the planting's garden. Anyone who can't see the garden
// is told the planting doesn't exist, the same answer as for one that doesn't.
async function requirePlantingCapability(
  tx: Executor,
  request: { plantingId: string; userId: string; capability: string; denied: string },
) {
  const found = await findPlantingGarden(tx, request.plantingId);
  if (!found) throw httpError(404, PLANTING_NOT_FOUND);
  return requireGardenCapability(tx, {
    gardenId: found.gardenId,
    userId: request.userId,
    capability: request.capability,
    denied: request.denied,
    notFound: PLANTING_NOT_FOUND,
  });
}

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

// Step 3 of adding a photo, after the file is uploaded: checks the file is what was promised and
// attaches it. A file that isn't is removed, so it can't be used or take up space.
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
    const found = await findStoredFile(tx, input.storedFileId);
    if (
      !found ||
      found.uploadedByUserId !== userId ||
      !found.storageObjectKey.startsWith(plantingFolder(plantingId))
    ) {
      throw httpError(404, UPLOAD_NOT_FOUND);
    }
    if (await storedFileHasPhoto(tx, found.id)) {
      throw httpError(409, "This photo has already been added.");
    }
    return found;
  });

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

  return inTransaction(async (tx) => {
    const created = await insertPhoto(tx, {
      storedFileId: file.id,
      plantingId,
      caption: input.caption,
    });
    if (!created) throw httpError(409, "This photo has already been added.");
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
  const urls = await createPhotoViewUrls(found.items.map((item) => item.storageObjectKey));
  return {
    items: found.items.map(({ storageObjectKey, ...item }) => ({
      ...item,
      url: urls.get(storageObjectKey) ?? null,
    })),
    next: found.next,
  };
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
