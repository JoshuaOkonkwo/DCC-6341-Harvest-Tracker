import { randomUUID } from "node:crypto";
import { httpError } from "../lib/httpError.js";
import {
  PHOTO_BUCKET,
  createPhotoUploadUrl,
  organizationFolder,
  removePhotoFiles,
} from "../lib/photoStorage.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import {
  findOrganizationPicture,
  setOrganizationPicture,
  storedFileIsOrganizationPicture,
  type OrganizationPicture,
} from "../repositories/organizationRepository.js";
import {
  findStoredFile,
  insertStoredFile,
  removeStoredFiles,
  storedFileHasPhoto,
} from "../repositories/storedFileRepository.js";
import { requireCapability, requireCapabilityAndLock } from "./organizationAccess.js";
import { getOrganization } from "./organizationService.js";
import { requireUploadedAsPromised, type PhotoMediaType } from "./photoService.js";

export type { OrganizationPicture };

const FILE_EXTENSIONS: Record<PhotoMediaType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
};

const DENIED = "Your role can't change this organization's pictures.";
const UPLOAD_NOT_FOUND = "Picture upload not found.";

// Changing an organization's pictures takes manage_organization, like its other settings.
function requirePictureRights(tx: Executor, organizationId: string, userId: string) {
  return requireCapability(tx, {
    organizationId,
    userId,
    capability: "manage_organization",
    denied: DENIED,
  });
}

// Step 1 of setting a banner or logo: records the pending file under the organization and returns a
// link to upload it to. The same upload serves either picture.
export async function startPictureUpload(
  userId: string,
  organizationId: string,
  input: { filename: string; mediaType: PhotoMediaType; byteSize: number },
) {
  const objectKey = `${organizationFolder(organizationId)}${randomUUID()}.${FILE_EXTENSIONS[input.mediaType]}`;
  return inTransaction(async (tx) => {
    await requirePictureRights(tx, organizationId, userId);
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

// Step 3, after the file is uploaded: checks it's what was promised and makes it the organization's
// banner or logo. Only the person who started an upload can use it, only for the organization it was
// started for, and only once; anyone else is told it doesn't exist. The picture it replaces is
// deleted, file and all. Returns the organization as GET does, with links to its pictures.
export async function setPicture(
  userId: string,
  organizationId: string,
  picture: OrganizationPicture,
  storedFileId: string,
) {
  const file = await inTransaction(async (tx) => {
    await requirePictureRights(tx, organizationId, userId);
    const found = await findStoredFile(tx, storedFileId);
    if (
      !found ||
      found.uploadedByUserId !== userId ||
      !found.storageObjectKey.startsWith(organizationFolder(organizationId)) ||
      (await storedFileIsOrganizationPicture(tx, found.id)) ||
      (await storedFileHasPhoto(tx, found.id))
    ) {
      throw httpError(404, UPLOAD_NOT_FOUND);
    }
    return found;
  });

  await requireUploadedAsPromised(file);

  await inTransaction(async (tx) => {
    await requireCapabilityAndLock(tx, {
      organizationId,
      userId,
      capability: "manage_organization",
      denied: DENIED,
    });
    // Checked again under the lock, so two requests can't both use the file.
    if (await storedFileIsOrganizationPicture(tx, file.id)) throw httpError(404, UPLOAD_NOT_FOUND);
    const replaced = await findOrganizationPicture(tx, organizationId, picture);
    await setOrganizationPicture(tx, organizationId, picture, file.id);
    if (replaced) await dropFile(tx, replaced);
  });
  return getOrganization(userId, organizationId);
}

// Takes the banner or logo away, deleting its file. The page shows the drawn pattern instead.
// Nothing to remove isn't an error. Returns the organization as GET does.
export async function removePicture(
  userId: string,
  organizationId: string,
  picture: OrganizationPicture,
) {
  await inTransaction(async (tx) => {
    await requireCapabilityAndLock(tx, {
      organizationId,
      userId,
      capability: "manage_organization",
      denied: DENIED,
    });
    const current = await findOrganizationPicture(tx, organizationId, picture);
    if (!current) return;
    await setOrganizationPicture(tx, organizationId, picture, null);
    await dropFile(tx, current);
  });
  return getOrganization(userId, organizationId);
}

// Deletes a picture's file: the database row, then Storage last, so if Storage fails the
// transaction undoes the rest and the picture isn't left pointing at nothing.
async function dropFile(tx: Executor, file: { id: string; storageObjectKey: string }) {
  await removeStoredFiles(tx, [file.id]);
  await removePhotoFiles([file.storageObjectKey]);
}
