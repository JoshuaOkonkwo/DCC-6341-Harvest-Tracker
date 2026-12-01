import { randomUUID } from "node:crypto";
import { db } from "../db/index.js";
import { httpError } from "../lib/httpError.js";
import {
  PHOTO_BUCKET,
  createPhotoUploadUrl,
  discussionFolder,
  removePhotoFiles,
} from "../lib/photoStorage.js";
import {
  findGardenOfRecord,
  findPost,
  findReply,
  insertPost,
  insertReply,
  listLatestReplies,
  listLinkRecordsOfPost,
  listLinksOfPosts,
  listPhotosOfOrganization,
  listPhotosOfPosts,
  listPostsOfOrganization,
  listRepliesOfPost,
  lockPost,
  markPostEdited,
  removePost,
  removeReply,
  replacePostLinks,
  replacePostPhotos,
  storedFileIsDiscussionPhoto,
  updateReplyBody,
  type LinkKind,
} from "../repositories/discussionRepository.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import { storedFileIsOrganizationPicture } from "../repositories/organizationRepository.js";
import { countAttempt } from "../repositories/rateLimitRepository.js";
import {
  findStoredFile,
  insertStoredFile,
  removeStoredFiles,
  storedFileHasPhoto,
} from "../repositories/storedFileRepository.js";
import { capabilitiesOnGarden } from "./gardenAccess.js";
import { organizationAccessOf, requireCapability, type Caller } from "./organizationAccess.js";
import { requireUploadedAsPromised, withViewUrls, type PhotoMediaType } from "./photoService.js";

export type PostInput = {
  body: string;
  photoIds?: string[];
  links?: { kind: LinkKind; id: string }[];
};
// A link sent when changing a post: a new one, or one the post already has, kept by its id. Keeping
// one by id works even when its author can no longer see the record, so it isn't lost on an edit.
export type LinkChange = { kind: LinkKind; id: string } | { linkId: string };
export type PostChanges = Partial<Omit<PostInput, "links">> & { links?: LinkChange[] };
type Page = { limit: number; after?: PageCursor };

const ORGANIZATION_NOT_FOUND = "Organization not found.";
const POST_NOT_FOUND = "Post not found.";
const REPLY_NOT_FOUND = "Reply not found.";
const UPLOAD_NOT_FOUND = "Photo upload not found.";
const POST_DENIED = "Your role can't post on this organization's discussion board.";
const NOT_YOUR_POST = "Only its author can change this post.";
const NOT_YOUR_REPLY = "Only its author can change this reply.";
const DELETE_POST_DENIED = "You can only delete your own posts.";
const DELETE_REPLY_DENIED = "You can only delete your own replies.";
const LINK_NOT_ON_POST = "That link isn't on this post.";
export const LINK_INVALID =
  "Link a planting, observation, or harvest from one of this organization's gardens that you can see.";

const FILE_EXTENSIONS: Record<PhotoMediaType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
};

// How many posts and replies one person can write in a minute, together. Kept in the database, so
// it holds however many copies of the API run.
const WRITES_PER_MINUTE = 10;
const WRITE_ACTION = "discussion_write";

async function limitWrites(userId: string) {
  const writes = await countAttempt(db, userId, WRITE_ACTION, 60);
  if (writes > WRITES_PER_MINUTE) {
    throw httpError(429, "You're posting too fast. Wait a minute and try again.");
  }
}

// The caller's access to the organization, or a 404 with this message for anyone who isn't an
// active member, so a private organization's posts aren't revealed.
async function requireMember(
  tx: Executor,
  organizationId: string,
  userId: string,
  notFound: string,
) {
  const caller = await organizationAccessOf(tx, organizationId, userId);
  if (!caller) throw httpError(404, notFound);
  return caller;
}

function canPost(caller: Caller) {
  return caller.capabilities.includes("post_discussion");
}

function canModerate(caller: Caller) {
  return caller.capabilities.includes("moderate_discussion");
}

// What the caller may do to a post or reply: edit their own while they can post, and delete their
// own, or anyone's if they moderate.
function actionsOn(caller: Caller, userId: string, authorUserId: string) {
  const mine = authorUserId === userId;
  return [
    ...(mine && canPost(caller) ? ["edit" as const] : []),
    ...(mine || canModerate(caller) ? ["delete" as const] : []),
  ];
}

type ReplyRow = {
  id: string;
  postId: string;
  author: { userId: string; firstName: string; lastName: string };
  body: string;
  createdAt: Date;
  editedAt: Date | null;
};

function describeReply(caller: Caller, userId: string, reply: ReplyRow) {
  return {
    id: reply.id,
    postId: reply.postId,
    author: reply.author,
    body: reply.body,
    createdAt: reply.createdAt,
    editedAt: reply.editedAt,
    actions: actionsOn(caller, userId, reply.author.userId),
  };
}

type PostRow = {
  id: string;
  organizationId: string;
  author: { userId: string; firstName: string; lastName: string };
  body: string;
  createdAt: Date;
  editedAt: Date | null;
  replyCount: number;
};

// Fills in posts as the API returns them: photos with links to view them, links to records (locked
// when the caller can't see the record's garden), the latest reply, and what the caller may do.
async function describePosts(tx: Executor, caller: Caller, userId: string, posts: PostRow[]) {
  const ids = posts.map((post) => post.id);
  const [photoRows, linkRows, latestReplies] = await Promise.all([
    listPhotosOfPosts(tx, ids),
    listLinksOfPosts(tx, ids),
    listLatestReplies(tx, ids),
  ]);
  const photos = await withViewUrls(photoRows);

  // Who may see a record is decided on its garden, once per garden.
  const canSeeGarden = new Map<string, boolean>();
  for (const link of linkRows) {
    if (canSeeGarden.has(link.gardenId)) continue;
    const capabilities = await capabilitiesOnGarden(
      tx,
      {
        id: link.gardenId,
        ownerUserId: link.gardenOwnerUserId,
        organizationId: link.gardenOrganizationId,
        isPublic: link.gardenIsPublic,
      },
      userId,
    );
    canSeeGarden.set(link.gardenId, capabilities.includes("view"));
  }

  return posts.map((post) => {
    const latest = latestReplies.find((reply) => reply.postId === post.id);
    return {
      id: post.id,
      organizationId: post.organizationId,
      author: post.author,
      body: post.body,
      createdAt: post.createdAt,
      editedAt: post.editedAt,
      photos: photos
        .filter((photo) => photo.postId === post.id)
        .map(({ storedFileId, url }) => ({ storedFileId, url })),
      links: linkRows
        .filter((link) => link.postId === post.id)
        .map((link) => {
          const kind: LinkKind = link.observationId
            ? "observation"
            : link.harvestId
              ? "harvest"
              : "planting";
          if (!canSeeGarden.get(link.gardenId)) return { id: link.id, kind, locked: true as const };
          return {
            id: link.id,
            kind,
            locked: false as const,
            recordId: link.observationId ?? link.harvestId ?? link.plantingId,
            plantingId: link.plantingId,
            cropName: link.cropName,
            variety: link.variety,
            bedName: link.bedName,
            gardenName: link.gardenName,
            date: link.observedAt ?? link.harvestedAt ?? link.plantedAt,
            yieldQuantity: kind === "harvest" ? link.yieldQuantity : null,
            yieldUnit: kind === "harvest" ? link.yieldUnit : null,
          };
        }),
      replyCount: post.replyCount,
      latestReply: latest ? describeReply(caller, userId, latest) : null,
      actions: actionsOn(caller, userId, post.author.userId),
    };
  });
}

// A post the caller can read, with their access to its organization. Anyone who isn't an active
// member of its organization is told it doesn't exist.
async function requireReadablePost(tx: Executor, postId: string, userId: string) {
  const post = await findPost(tx, postId);
  if (!post) throw httpError(404, POST_NOT_FOUND);
  const caller = await requireMember(tx, post.organizationId, userId, POST_NOT_FOUND);
  return { post, caller };
}

// Checks each link is to a record in one of the organization's gardens that the poster can see.
// Anything else, including a record that doesn't exist, gets the same 400.
async function requireLinkable(
  tx: Executor,
  organizationId: string,
  userId: string,
  links: { kind: LinkKind; id: string }[],
) {
  for (const link of links) {
    const found = await findGardenOfRecord(tx, link.kind, link.id);
    if (!found || found.organizationId !== organizationId) throw httpError(400, LINK_INVALID);
    const capabilities = await capabilitiesOnGarden(tx, found, userId);
    if (!capabilities.includes("view")) throw httpError(400, LINK_INVALID);
  }
}

type PendingFile = NonNullable<Awaited<ReturnType<typeof findStoredFile>>>;

// The pending uploads this person started for this board, not yet used anywhere. Anyone else's, or
// one used already, is told it doesn't exist.
async function requirePendingUploads(
  tx: Executor,
  organizationId: string,
  userId: string,
  storedFileIds: string[],
) {
  const files: PendingFile[] = [];
  for (const id of storedFileIds) {
    const found = await findStoredFile(tx, id);
    if (
      !found ||
      found.uploadedByUserId !== userId ||
      !found.storageObjectKey.startsWith(discussionFolder(organizationId)) ||
      (await storedFileIsDiscussionPhoto(tx, found.id)) ||
      (await storedFileHasPhoto(tx, found.id)) ||
      (await storedFileIsOrganizationPicture(tx, found.id))
    ) {
      throw httpError(404, UPLOAD_NOT_FOUND);
    }
    files.push(found);
  }
  return files;
}

// Step 1 of putting a photo on a post: records the pending file under the board and returns a link
// to upload it to.
export async function startDiscussionPhotoUpload(
  userId: string,
  organizationId: string,
  input: { filename: string; mediaType: PhotoMediaType; byteSize: number },
) {
  const objectKey = `${discussionFolder(organizationId)}${randomUUID()}.${FILE_EXTENSIONS[input.mediaType]}`;
  return inTransaction(async (tx) => {
    await requireCapability(tx, {
      organizationId,
      userId,
      capability: "post_discussion",
      denied: POST_DENIED,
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

export async function listPosts(userId: string, organizationId: string, page: Page) {
  return inTransaction(async (tx) => {
    const caller = await requireMember(tx, organizationId, userId, ORGANIZATION_NOT_FOUND);
    const found = await listPostsOfOrganization(tx, organizationId, page);
    return { items: await describePosts(tx, caller, userId, found.items), next: found.next };
  });
}

export async function getPost(userId: string, postId: string) {
  return inTransaction(async (tx) => {
    const { post, caller } = await requireReadablePost(tx, postId, userId);
    const [described] = await describePosts(tx, caller, userId, [post]);
    return described!;
  });
}

// Writes a post. Its photos are checked as uploaded before the post is made, so a post never points
// at a file that isn't there.
export async function createPost(userId: string, organizationId: string, input: PostInput) {
  await limitWrites(userId);
  const files = await inTransaction(async (tx) => {
    await requireCapability(tx, {
      organizationId,
      userId,
      capability: "post_discussion",
      denied: POST_DENIED,
    });
    await requireLinkable(tx, organizationId, userId, input.links ?? []);
    return requirePendingUploads(tx, organizationId, userId, input.photoIds ?? []);
  });
  for (const file of files) await requireUploadedAsPromised(file);

  const postId = await inTransaction(async (tx) => {
    await requireCapability(tx, {
      organizationId,
      userId,
      capability: "post_discussion",
      denied: POST_DENIED,
    });
    // Checked again here, so two requests can't both use one upload.
    await requirePendingUploads(tx, organizationId, userId, input.photoIds ?? []);
    const post = await insertPost(tx, { organizationId, authorUserId: userId, body: input.body });
    await replacePostPhotos(tx, post.id, input.photoIds ?? []);
    await replacePostLinks(tx, post.id, input.links ?? []);
    return post.id;
  });
  return getPost(userId, postId);
}

// The author changes their post. Each field sent replaces the whole of it: photos left out are
// deleted, file and all.
export async function updatePost(userId: string, postId: string, changes: PostChanges) {
  async function requireAuthor(tx: Executor) {
    const { post, caller } = await requireReadablePost(tx, postId, userId);
    if (post.authorUserId !== userId) throw httpError(403, NOT_YOUR_POST);
    if (!canPost(caller)) throw httpError(403, POST_DENIED);
    return post;
  }

  // Turns the links sent into the records they point at. Kept links needn't be checked again: their
  // author could see them when they linked them.
  async function resolveLinks(tx: Executor, organizationId: string, links: LinkChange[]) {
    const existing = await listLinkRecordsOfPost(tx, postId);
    const added = links.filter(
      (link): link is { kind: LinkKind; id: string } => !("linkId" in link),
    );
    await requireLinkable(tx, organizationId, userId, added);
    const records = links.map((link) => {
      if (!("linkId" in link)) return link;
      const kept = existing.find((row) => row.id === link.linkId);
      if (!kept) throw httpError(400, LINK_NOT_ON_POST);
      return kept.record;
    });
    const keys = records.map((record) => `${record.kind}:${record.id}`);
    if (new Set(keys).size !== keys.length)
      throw httpError(400, "A record can only be linked once.");
    return records;
  }

  const { files, current } = await inTransaction(async (tx) => {
    const post = await requireAuthor(tx);
    if (changes.links) await resolveLinks(tx, post.organizationId, changes.links);
    const current = (await listPhotosOfPosts(tx, [postId])).map((photo) => photo.storedFileId);
    const added = (changes.photoIds ?? []).filter((id) => !current.includes(id));
    return {
      files: await requirePendingUploads(tx, post.organizationId, userId, added),
      current,
    };
  });
  for (const file of files) await requireUploadedAsPromised(file);

  await inTransaction(async (tx) => {
    await requireAuthor(tx);
    await lockPost(tx, postId);
    const post = await requireAuthor(tx);
    if (changes.photoIds) {
      const now = await listPhotosOfPosts(tx, [postId]);
      const kept = now.map((photo) => photo.storedFileId);
      // The photos changed while the new ones were being checked; start again from the post.
      if (kept.join() !== current.join())
        throw httpError(409, "This post just changed. Try again.");
      await requirePendingUploads(
        tx,
        post.organizationId,
        userId,
        changes.photoIds.filter((id) => !kept.includes(id)),
      );
      const dropped = now.filter((photo) => !changes.photoIds!.includes(photo.storedFileId));
      await replacePostPhotos(tx, postId, changes.photoIds);
      await removeStoredFiles(
        tx,
        dropped.map((photo) => photo.storedFileId),
      );
      // Storage goes last, so if it fails the transaction undoes the rest.
      await removePhotoFiles(dropped.map((photo) => photo.storageObjectKey));
    }
    if (changes.links) {
      await replacePostLinks(
        tx,
        postId,
        await resolveLinks(tx, post.organizationId, changes.links),
      );
    }
    await markPostEdited(tx, postId, changes.body);
  });
  return getPost(userId, postId);
}

// Deletes a post with its replies and photos. Its author can, and so can anyone who moderates.
export async function deletePost(userId: string, postId: string) {
  await inTransaction(async (tx) => {
    // Checked before taking the lock, so people who can't delete it never hold it, and again after.
    await requireReadablePost(tx, postId, userId);
    await lockPost(tx, postId);
    const { post, caller } = await requireReadablePost(tx, postId, userId);
    if (post.authorUserId !== userId && !canModerate(caller)) {
      throw httpError(403, DELETE_POST_DENIED);
    }
    const photos = await listPhotosOfPosts(tx, [postId]);
    await removePost(tx, postId);
    await removeStoredFiles(
      tx,
      photos.map((photo) => photo.storedFileId),
    );
    await removePhotoFiles(photos.map((photo) => photo.storageObjectKey));
  });
}

export async function listBoardPhotos(userId: string, organizationId: string, page: Page) {
  return inTransaction(async (tx) => {
    await requireMember(tx, organizationId, userId, ORGANIZATION_NOT_FOUND);
    const found = await listPhotosOfOrganization(tx, organizationId, page);
    return { items: await withViewUrls(found.items), next: found.next };
  });
}

// ---- Replies ----

export async function listReplies(userId: string, postId: string, page: Page) {
  return inTransaction(async (tx) => {
    const { caller } = await requireReadablePost(tx, postId, userId);
    const found = await listRepliesOfPost(tx, postId, page);
    return {
      items: found.items.map((reply) => describeReply(caller, userId, reply)),
      next: found.next,
    };
  });
}

export async function createReply(userId: string, postId: string, body: string) {
  await limitWrites(userId);
  const replyId = await inTransaction(async (tx) => {
    const { caller } = await requireReadablePost(tx, postId, userId);
    if (!canPost(caller)) throw httpError(403, POST_DENIED);
    return (await insertReply(tx, { postId, authorUserId: userId, body })).id;
  });
  return getReply(userId, replyId);
}

async function requireReadableReply(tx: Executor, replyId: string, userId: string) {
  const reply = await findReply(tx, replyId);
  if (!reply) throw httpError(404, REPLY_NOT_FOUND);
  const caller = await requireMember(tx, reply.organizationId, userId, REPLY_NOT_FOUND);
  return { reply, caller };
}

async function getReply(userId: string, replyId: string) {
  return inTransaction(async (tx) => {
    const { reply, caller } = await requireReadableReply(tx, replyId, userId);
    return describeReply(caller, userId, reply);
  });
}

export async function updateReply(userId: string, replyId: string, body: string) {
  await inTransaction(async (tx) => {
    const { reply, caller } = await requireReadableReply(tx, replyId, userId);
    if (reply.authorUserId !== userId) throw httpError(403, NOT_YOUR_REPLY);
    if (!canPost(caller)) throw httpError(403, POST_DENIED);
    await updateReplyBody(tx, replyId, body);
  });
  return getReply(userId, replyId);
}

export async function deleteReply(userId: string, replyId: string) {
  await inTransaction(async (tx) => {
    const { reply, caller } = await requireReadableReply(tx, replyId, userId);
    if (reply.authorUserId !== userId && !canModerate(caller)) {
      throw httpError(403, DELETE_REPLY_DENIED);
    }
    await removeReply(tx, replyId);
  });
}
