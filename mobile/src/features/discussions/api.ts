import type { PickedPhoto } from "@/features/plantings/photo-picker";
import { apiRequest, type Page } from "@/lib/api";
import { sendToStorage } from "@/lib/storage-upload";

import type { BoardPhoto, DiscussionPost, DiscussionReply, LinkChange, LinkTarget } from "./types";

// What a post is written with. photoIds are storedFileIds from uploadDiscussionPhoto, in order.
export type PostInput = { body: string; photoIds?: string[]; links?: LinkTarget[] };

// What changing a post sends: only the fields that changed, each replacing the whole of it.
export type PostChanges = Partial<Omit<PostInput, "links">> & { links?: LinkChange[] };

// Newest first.
export function listPosts(organizationId: string, options: { cursor?: string } = {}) {
  return apiRequest<Page<DiscussionPost>>(`/organizations/${organizationId}/discussion-posts`, {
    query: { cursor: options.cursor },
  });
}

export function createPost(organizationId: string, input: PostInput) {
  return apiRequest<DiscussionPost>(`/organizations/${organizationId}/discussion-posts`, {
    method: "POST",
    body: input,
  });
}

export function getPost(postId: string) {
  return apiRequest<DiscussionPost>(`/discussion-posts/${postId}`);
}

// Each field sent replaces the whole of it: photos left out of photoIds are deleted.
export function updatePost(postId: string, changes: PostChanges) {
  return apiRequest<DiscussionPost>(`/discussion-posts/${postId}`, {
    method: "PATCH",
    body: changes,
  });
}

export function deletePost(postId: string) {
  return apiRequest<void>(`/discussion-posts/${postId}`, { method: "DELETE" });
}

// Oldest first.
export function listReplies(postId: string, options: { cursor?: string } = {}) {
  return apiRequest<Page<DiscussionReply>>(`/discussion-posts/${postId}/replies`, {
    query: { cursor: options.cursor },
  });
}

export function createReply(postId: string, body: string) {
  return apiRequest<DiscussionReply>(`/discussion-posts/${postId}/replies`, {
    method: "POST",
    body: { body },
  });
}

export function updateReply(replyId: string, body: string) {
  return apiRequest<DiscussionReply>(`/discussion-replies/${replyId}`, {
    method: "PATCH",
    body: { body },
  });
}

export function deleteReply(replyId: string) {
  return apiRequest<void>(`/discussion-replies/${replyId}`, { method: "DELETE" });
}

// Every photo on the board, newest post first.
export function listBoardPhotos(organizationId: string, options: { cursor?: string } = {}) {
  return apiRequest<Page<BoardPhoto>>(`/organizations/${organizationId}/discussion-photos`, {
    query: { cursor: options.cursor },
  });
}

// The first two of a photo's three steps (see "File interface" in docs/api.md): ask the API where to
// send the file, then send it straight to Storage. Returns its storedFileId, which the post then
// takes in photoIds.
export async function uploadDiscussionPhoto(organizationId: string, photo: PickedPhoto) {
  const { storedFileId, uploadUrl } = await apiRequest<{ storedFileId: string; uploadUrl: string }>(
    `/organizations/${organizationId}/discussion-photo-uploads`,
    {
      method: "POST",
      body: { filename: photo.filename, mediaType: photo.mediaType, byteSize: photo.byteSize },
    },
  );
  await sendToStorage(uploadUrl, photo);
  return storedFileId;
}
