import { supabaseAdmin } from "./supabase.js";

// The photos bucket in Storage. Buckets are private: files are only reached through signed URLs,
// which are never stored.
export const PHOTO_BUCKET = "photos";

// A photo's file lives under its planting, so a file can't be attached to a different one, and a
// pending file can still be traced to its planting.
export function plantingFolder(plantingId: string) {
  return `plantings/${plantingId}/`;
}

// An organization's banner and logo live under the organization, the same way.
export function organizationFolder(organizationId: string) {
  return `organizations/${organizationId}/`;
}

// Photos on an organization's discussion board live in a folder of their own, apart from its banner
// and logo, so an upload for one can't be used as the other.
export function discussionFolder(organizationId: string) {
  return `discussions/${organizationId}/`;
}

// A class's files live under the class, so deleting the class can find them. Evidence a student
// attaches to a submission version lives under that version, so it can't be attached to another.
export function classroomFolder(classroomId: string) {
  return `classrooms/${classroomId}/`;
}

export function submissionFolder(classroomId: string, submissionId: string) {
  return `${classroomFolder(classroomId)}submissions/${submissionId}/`;
}

// How long a link to view a photo keeps working, in seconds.
const VIEW_URL_SECONDS = 15 * 60;

function photos() {
  return supabaseAdmin.storage.from(PHOTO_BUCKET);
}

export async function createPhotoUploadUrl(objectKey: string) {
  const { data, error } = await photos().createSignedUploadUrl(objectKey);
  if (error) throw error;
  return data.signedUrl;
}

// The size and type of a file that has been uploaded, or undefined if it hasn't.
export async function findUploadedPhoto(objectKey: string) {
  // A missing file comes back as false with an error attached. Any other failure throws by itself.
  const { data: exists } = await photos().exists(objectKey);
  if (!exists) return undefined;
  const { data, error } = await photos().info(objectKey);
  if (error) throw error;
  return { byteSize: data.size, mediaType: data.contentType };
}

// A link to view each file, by its key. A file Storage can't find has no link.
export async function createPhotoViewUrls(objectKeys: string[]) {
  const urls = new Map<string, string>();
  if (objectKeys.length === 0) return urls;
  const { data, error } = await photos().createSignedUrls(objectKeys, VIEW_URL_SECONDS);
  if (error) throw error;
  for (const { path, signedUrl } of data) {
    if (path && signedUrl) urls.set(path, signedUrl);
  }
  return urls;
}

// One file's link, or null when there's no file.
export async function createPhotoViewUrl(objectKey: string | null) {
  if (objectKey === null) return null;
  return (await createPhotoViewUrls([objectKey])).get(objectKey) ?? null;
}

// Removing a file that is already gone isn't an error.
export async function removePhotoFiles(objectKeys: string[]) {
  if (objectKeys.length === 0) return;
  const { error } = await photos().remove(objectKeys);
  if (error) throw error;
}
