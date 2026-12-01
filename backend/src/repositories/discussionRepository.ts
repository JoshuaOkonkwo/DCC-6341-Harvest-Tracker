import { and, asc, count, desc, eq, getTableColumns, inArray, sql } from "drizzle-orm";
import {
  discussionPost,
  discussionPostLink,
  discussionPostPhoto,
  discussionReply,
  garden,
  gardenBed,
  growthObservation,
  harvest,
  planting,
  profile,
  storedFile,
} from "../db/schema/index.js";
import type { Executor } from "./executor.js";
import { afterCursor, createdAtText, toPage, type PageCursor } from "./keysetPage.js";

export type LinkKind = "planting" | "observation" | "harvest";

const author = {
  userId: profile.id,
  firstName: profile.firstName,
  lastName: profile.lastName,
};

// ---- Posts ----

// A board's posts, newest first, with their authors and how many replies each has.
export async function listPostsOfOrganization(
  executor: Executor,
  organizationId: string,
  options: { limit: number; after?: PageCursor },
) {
  const replyCount = executor
    .select({ postId: discussionReply.postId, replies: count().as("replies") })
    .from(discussionReply)
    .groupBy(discussionReply.postId)
    .as("reply_count");
  const rows = await executor
    .select({
      ...getTableColumns(discussionPost),
      author,
      replyCount: sql<number>`coalesce(${replyCount.replies}, 0)::int`,
      createdAtExact: createdAtText(discussionPost.createdAt),
    })
    .from(discussionPost)
    .innerJoin(profile, eq(profile.id, discussionPost.authorUserId))
    .leftJoin(replyCount, eq(replyCount.postId, discussionPost.id))
    .where(
      and(
        eq(discussionPost.organizationId, organizationId),
        afterCursor(
          { createdAt: discussionPost.createdAt, id: discussionPost.id },
          options.after,
          "desc",
        ),
      ),
    )
    .orderBy(desc(discussionPost.createdAt), desc(discussionPost.id))
    .limit(options.limit + 1);
  return toPage(rows, options.limit, (row) => row.id);
}

// One post, with its author and how many replies it has.
export async function findPost(executor: Executor, postId: string) {
  const [found] = await executor
    .select({
      ...getTableColumns(discussionPost),
      author,
      replyCount: sql<number>`(select count(*) from ${discussionReply} where ${discussionReply.postId} = ${discussionPost.id})::int`,
    })
    .from(discussionPost)
    .innerJoin(profile, eq(profile.id, discussionPost.authorUserId))
    .where(eq(discussionPost.id, postId));
  return found;
}

// Locks a post while it changes, so an edit and a delete, or two edits, don't interleave.
export async function lockPost(executor: Executor, postId: string) {
  const [found] = await executor
    .select({ id: discussionPost.id })
    .from(discussionPost)
    .where(eq(discussionPost.id, postId))
    .for("update");
  return found;
}

export async function insertPost(
  executor: Executor,
  input: { organizationId: string; authorUserId: string; body: string },
) {
  const [created] = await executor.insert(discussionPost).values(input).returning();
  if (!created) throw new Error("Failed to create discussion post");
  return created;
}

// Marks the post edited, and changes its text when given.
export async function markPostEdited(executor: Executor, postId: string, body?: string) {
  await executor
    .update(discussionPost)
    .set({ ...(body === undefined ? {} : { body }), editedAt: sql`now()`, updatedAt: sql`now()` })
    .where(eq(discussionPost.id, postId));
}

export async function removePost(executor: Executor, postId: string) {
  await executor.delete(discussionPost).where(eq(discussionPost.id, postId));
}

// ---- Photos ----

// The photos of these posts, in each post's order, with where their files are stored.
export async function listPhotosOfPosts(executor: Executor, postIds: string[]) {
  if (postIds.length === 0) return [];
  return executor
    .select({
      postId: discussionPostPhoto.postId,
      storedFileId: discussionPostPhoto.storedFileId,
      storageObjectKey: storedFile.storageObjectKey,
    })
    .from(discussionPostPhoto)
    .innerJoin(storedFile, eq(storedFile.id, discussionPostPhoto.storedFileId))
    .where(inArray(discussionPostPhoto.postId, postIds))
    .orderBy(asc(discussionPostPhoto.postId), asc(discussionPostPhoto.position));
}

export async function storedFileIsDiscussionPhoto(executor: Executor, storedFileId: string) {
  const [found] = await executor
    .select({ postId: discussionPostPhoto.postId })
    .from(discussionPostPhoto)
    .where(eq(discussionPostPhoto.storedFileId, storedFileId));
  return found !== undefined;
}

// Sets a post's photos to exactly these files, in this order. The rows go first, so positions can
// be given again from 0.
export async function replacePostPhotos(
  executor: Executor,
  postId: string,
  storedFileIds: string[],
) {
  await executor.delete(discussionPostPhoto).where(eq(discussionPostPhoto.postId, postId));
  if (storedFileIds.length === 0) return;
  await executor
    .insert(discussionPostPhoto)
    .values(storedFileIds.map((storedFileId, position) => ({ postId, storedFileId, position })));
}

// Every photo on a board, newest post first. Photos of one post come in no set order between them.
export async function listPhotosOfOrganization(
  executor: Executor,
  organizationId: string,
  options: { limit: number; after?: PageCursor },
) {
  const rows = await executor
    .select({
      storedFileId: discussionPostPhoto.storedFileId,
      postId: discussionPostPhoto.postId,
      storageObjectKey: storedFile.storageObjectKey,
      createdAt: discussionPost.createdAt,
      createdAtExact: createdAtText(discussionPost.createdAt),
    })
    .from(discussionPostPhoto)
    .innerJoin(discussionPost, eq(discussionPost.id, discussionPostPhoto.postId))
    .innerJoin(storedFile, eq(storedFile.id, discussionPostPhoto.storedFileId))
    .where(
      and(
        eq(discussionPost.organizationId, organizationId),
        afterCursor(
          { createdAt: discussionPost.createdAt, id: discussionPostPhoto.storedFileId },
          options.after,
          "desc",
        ),
      ),
    )
    .orderBy(desc(discussionPost.createdAt), desc(discussionPostPhoto.storedFileId))
    .limit(options.limit + 1);
  return toPage(rows, options.limit, (row) => row.storedFileId);
}

// ---- Links ----

// The links of these posts, in each post's order, with what each record is and the garden it's in,
// since who may see it is decided on the garden.
export async function listLinksOfPosts(executor: Executor, postIds: string[]) {
  if (postIds.length === 0) return [];
  const plantingId = sql<string>`coalesce(${discussionPostLink.plantingId}, ${growthObservation.plantingId}, ${harvest.plantingId})`;
  return executor
    .select({
      id: discussionPostLink.id,
      postId: discussionPostLink.postId,
      linkedPlantingId: discussionPostLink.plantingId,
      observationId: discussionPostLink.growthObservationId,
      harvestId: discussionPostLink.harvestId,
      plantingId: planting.id,
      cropName: planting.cropName,
      variety: planting.variety,
      plantedAt: planting.plantedAt,
      observedAt: growthObservation.observedAt,
      harvestedAt: harvest.harvestedAt,
      yieldQuantity: harvest.yieldQuantity,
      yieldUnit: harvest.yieldUnit,
      bedName: gardenBed.name,
      gardenId: garden.id,
      gardenName: garden.name,
      gardenOwnerUserId: garden.ownerUserId,
      gardenOrganizationId: garden.organizationId,
      gardenIsPublic: garden.isPublic,
    })
    .from(discussionPostLink)
    .leftJoin(growthObservation, eq(growthObservation.id, discussionPostLink.growthObservationId))
    .leftJoin(harvest, eq(harvest.id, discussionPostLink.harvestId))
    .innerJoin(planting, eq(planting.id, plantingId))
    .innerJoin(gardenBed, eq(gardenBed.id, planting.gardenBedId))
    .innerJoin(garden, eq(garden.id, gardenBed.gardenId))
    .where(inArray(discussionPostLink.postId, postIds))
    .orderBy(asc(discussionPostLink.postId), asc(discussionPostLink.position));
}

// The garden a planting, observation, or harvest is in, or undefined if there's no such record.
export async function findGardenOfRecord(executor: Executor, kind: LinkKind, id: string) {
  const plantingId =
    kind === "planting"
      ? sql`${id}::uuid`
      : kind === "observation"
        ? sql`(select ${growthObservation.plantingId} from ${growthObservation} where ${growthObservation.id} = ${id})`
        : sql`(select ${harvest.plantingId} from ${harvest} where ${harvest.id} = ${id})`;
  const [found] = await executor
    .select({
      id: garden.id,
      ownerUserId: garden.ownerUserId,
      organizationId: garden.organizationId,
      isPublic: garden.isPublic,
    })
    .from(planting)
    .innerJoin(gardenBed, eq(gardenBed.id, planting.gardenBedId))
    .innerJoin(garden, eq(garden.id, gardenBed.gardenId))
    .where(eq(planting.id, plantingId));
  return found;
}

// A post's links as stored: which record each points at, by kind.
export async function listLinkRecordsOfPost(executor: Executor, postId: string) {
  const rows = await executor
    .select({
      id: discussionPostLink.id,
      plantingId: discussionPostLink.plantingId,
      growthObservationId: discussionPostLink.growthObservationId,
      harvestId: discussionPostLink.harvestId,
    })
    .from(discussionPostLink)
    .where(eq(discussionPostLink.postId, postId));
  return rows.map((row) => ({
    id: row.id,
    record: row.growthObservationId
      ? { kind: "observation" as const, id: row.growthObservationId }
      : row.harvestId
        ? { kind: "harvest" as const, id: row.harvestId }
        : { kind: "planting" as const, id: row.plantingId! },
  }));
}

const LINK_COLUMN = {
  planting: "plantingId",
  observation: "growthObservationId",
  harvest: "harvestId",
} as const;

// Sets a post's links to exactly these records, in this order.
export async function replacePostLinks(
  executor: Executor,
  postId: string,
  links: { kind: LinkKind; id: string }[],
) {
  await executor.delete(discussionPostLink).where(eq(discussionPostLink.postId, postId));
  if (links.length === 0) return;
  await executor
    .insert(discussionPostLink)
    .values(
      links.map((link, position) => ({ postId, position, [LINK_COLUMN[link.kind]]: link.id })),
    );
}

// ---- Replies ----

// A post's replies, oldest first.
export async function listRepliesOfPost(
  executor: Executor,
  postId: string,
  options: { limit: number; after?: PageCursor },
) {
  const rows = await executor
    .select({
      ...getTableColumns(discussionReply),
      author,
      createdAtExact: createdAtText(discussionReply.createdAt),
    })
    .from(discussionReply)
    .innerJoin(profile, eq(profile.id, discussionReply.authorUserId))
    .where(
      and(
        eq(discussionReply.postId, postId),
        afterCursor(
          { createdAt: discussionReply.createdAt, id: discussionReply.id },
          options.after,
          "asc",
        ),
      ),
    )
    .orderBy(asc(discussionReply.createdAt), asc(discussionReply.id))
    .limit(options.limit + 1);
  return toPage(rows, options.limit, (row) => row.id);
}

// The newest reply of each of these posts.
export async function listLatestReplies(executor: Executor, postIds: string[]) {
  if (postIds.length === 0) return [];
  return executor
    .selectDistinctOn([discussionReply.postId], { ...getTableColumns(discussionReply), author })
    .from(discussionReply)
    .innerJoin(profile, eq(profile.id, discussionReply.authorUserId))
    .where(inArray(discussionReply.postId, postIds))
    .orderBy(discussionReply.postId, desc(discussionReply.createdAt), desc(discussionReply.id));
}

// One reply, with its author and its post's organization.
export async function findReply(executor: Executor, replyId: string) {
  const [found] = await executor
    .select({
      ...getTableColumns(discussionReply),
      author,
      organizationId: discussionPost.organizationId,
    })
    .from(discussionReply)
    .innerJoin(discussionPost, eq(discussionPost.id, discussionReply.postId))
    .innerJoin(profile, eq(profile.id, discussionReply.authorUserId))
    .where(eq(discussionReply.id, replyId));
  return found;
}

export async function insertReply(
  executor: Executor,
  input: { postId: string; authorUserId: string; body: string },
) {
  const [created] = await executor.insert(discussionReply).values(input).returning();
  if (!created) throw new Error("Failed to create discussion reply");
  return created;
}

export async function updateReplyBody(executor: Executor, replyId: string, body: string) {
  await executor
    .update(discussionReply)
    .set({ body, editedAt: sql`now()`, updatedAt: sql`now()` })
    .where(eq(discussionReply.id, replyId));
}

export async function removeReply(executor: Executor, replyId: string) {
  await executor.delete(discussionReply).where(eq(discussionReply.id, replyId));
}
