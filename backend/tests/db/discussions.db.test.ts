import { inArray, like, or } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { discussionPost, storedFile } from "../../src/db/schema/index.js";
import { PHOTO_BUCKET } from "../../src/lib/photoStorage.js";
import { supabaseAdmin } from "../../src/lib/supabase.js";
import {
  createPost,
  createReply,
  deletePost,
  deleteReply,
  getPost,
  LINK_INVALID,
  listBoardPhotos,
  listPosts,
  listReplies,
  startDiscussionPhotoUpload,
  updatePost,
  updateReply,
} from "../../src/services/discussionService.js";
import { createHarvest, deleteHarvest } from "../../src/services/harvestService.js";
import { addBed, createPlanting } from "./support/beds.js";
import { errorMessage, errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
const organizationIds: string[] = [];

const IMAGE = Buffer.from("not really an image, but Storage only checks the declared type");
const PAGE = { limit: 20 };

// Posts go before the organizations fixtures removes, and stored files before their users, so the
// board's files are cleared first, from the database and from Storage.
afterEach(async () => {
  const ids = organizationIds.splice(0);
  if (ids.length > 0) {
    await db.delete(discussionPost).where(inArray(discussionPost.organizationId, ids));
    const files = await db
      .select()
      .from(storedFile)
      .where(or(...ids.map((id) => like(storedFile.storageObjectKey, `discussions/${id}/%`))));
    if (files.length > 0) {
      await db.delete(storedFile).where(
        inArray(
          storedFile.id,
          files.map((file) => file.id),
        ),
      );
      await supabaseAdmin.storage
        .from(PHOTO_BUCKET)
        .remove(files.map((file) => file.storageObjectKey));
    }
  }
  await fixtures.cleanup();
});

// An organization with a Manager, a Contributor, and a Viewer, and a garden with a tomato planting.
async function board() {
  const managerId = await fixtures.user("Maya", "Lopez");
  const contributorId = await fixtures.user("Sam", "Ortiz");
  const viewerId = await fixtures.user("Vic", "Tran");
  const outsiderId = await fixtures.user("Out", "Sider");
  const { organization } = await fixtures.organizationWithManager(managerId);
  organizationIds.push(organization.id);
  await fixtures.member(organization.id, contributorId, "Contributor");
  await fixtures.member(organization.id, viewerId, "Viewer");
  const garden = await fixtures.organizationGarden(organization.id, managerId);
  const bed = await addBed(managerId, garden.id, { name: "Bed A" });
  const tomato = await createPlanting(managerId, bed.id, {
    cropName: "Tomato",
    variety: "Roma",
    plantedAt: "2026-03-15T12:00:00.000Z",
    initialQuantity: "6",
    initialQuantityUnit: "plants",
  });
  return {
    organizationId: organization.id,
    managerId,
    contributorId,
    viewerId,
    outsiderId,
    garden,
    tomato,
  };
}

async function uploadPhoto(userId: string, organizationId: string) {
  const { storedFileId, uploadUrl } = await startDiscussionPhotoUpload(userId, organizationId, {
    filename: "flowers.jpg",
    mediaType: "image/jpeg",
    byteSize: IMAGE.length,
  });
  const res = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "image/jpeg" },
    body: new Uint8Array(IMAGE),
  });
  if (!res.ok) throw new Error(`Upload failed: ${res.status} ${await res.text()}`);
  return storedFileId;
}

async function fileExists(storedFileId: string) {
  const rows = await db
    .select()
    .from(storedFile)
    .where(inArray(storedFile.id, [storedFileId]));
  return rows.length > 0;
}

describe("posting", () => {
  it("lets a Contributor post with a photo and a link, and every member read it", async () => {
    const b = await board();
    const photoId = await uploadPhoto(b.contributorId, b.organizationId);

    const post = await createPost(b.contributorId, b.organizationId, {
      body: "The tomatoes are flowering!",
      photoIds: [photoId],
      links: [{ kind: "planting", id: b.tomato.id }],
    });

    expect(post).toMatchObject({
      body: "The tomatoes are flowering!",
      author: { userId: b.contributorId, firstName: "Sam", lastName: "Ortiz" },
      editedAt: null,
      replyCount: 0,
      latestReply: null,
      actions: ["edit", "delete"],
      links: [
        {
          kind: "planting",
          locked: false,
          recordId: b.tomato.id,
          plantingId: b.tomato.id,
          cropName: "Tomato",
          variety: "Roma",
          bedName: "Bed A",
          gardenName: "School garden",
        },
      ],
    });
    expect(post.photos).toEqual([{ storedFileId: photoId, url: expect.any(String) }]);

    const forViewer = await listPosts(b.viewerId, b.organizationId, PAGE);
    expect(forViewer.items.map((item) => item.id)).toEqual([post.id]);
    expect(forViewer.items[0]!.actions).toEqual([]);
    const forManager = await getPost(b.managerId, post.id);
    expect(forManager.actions).toEqual(["delete"]);
  });

  it("lists posts newest first, in pages", async () => {
    const b = await board();
    const first = await createPost(b.managerId, b.organizationId, { body: "First" });
    const second = await createPost(b.managerId, b.organizationId, { body: "Second" });

    const page1 = await listPosts(b.viewerId, b.organizationId, { limit: 1 });
    expect(page1.items.map((item) => item.id)).toEqual([second.id]);
    const page2 = await listPosts(b.viewerId, b.organizationId, {
      limit: 1,
      after: page1.next ?? undefined,
    });
    expect(page2.items.map((item) => item.id)).toEqual([first.id]);
    expect(page2.next).toBeNull();
  });

  it("keeps Viewers to reading, and the board hidden from non-members", async () => {
    const b = await board();
    const post = await createPost(b.managerId, b.organizationId, { body: "Hello" });

    expect(await errorStatus(createPost(b.viewerId, b.organizationId, { body: "Hi" }))).toBe(403);
    expect(await errorStatus(createReply(b.viewerId, post.id, "Hi"))).toBe(403);
    expect(
      await errorStatus(
        startDiscussionPhotoUpload(b.viewerId, b.organizationId, {
          filename: "a.jpg",
          mediaType: "image/jpeg",
          byteSize: 10,
        }),
      ),
    ).toBe(403);
    expect(await errorStatus(listPosts(b.outsiderId, b.organizationId, PAGE))).toBe(404);
    expect(await errorStatus(getPost(b.outsiderId, post.id))).toBe(404);
    expect(await errorStatus(listReplies(b.outsiderId, post.id, PAGE))).toBe(404);
    expect(await errorStatus(createPost(b.outsiderId, b.organizationId, { body: "Hi" }))).toBe(404);
  });

  it("refuses links to records outside the organization's gardens the poster can see", async () => {
    const b = await board();
    const otherOwnerId = await fixtures.user("Other", "Owner");
    const { organization: other } = await fixtures.organizationWithManager(otherOwnerId);
    organizationIds.push(other.id);
    const otherGarden = await fixtures.organizationGarden(other.id, otherOwnerId);
    const otherBed = await addBed(otherOwnerId, otherGarden.id, { name: "Bed Z" });
    const otherPlanting = await createPlanting(otherOwnerId, otherBed.id, {
      cropName: "Kale",
      plantedAt: "2026-03-15T12:00:00.000Z",
      initialQuantity: "1",
      initialQuantityUnit: "plants",
    });
    await fixtures.hideGardenFromRole(b.garden.id, "Contributor");

    for (const link of [
      { kind: "planting" as const, id: otherPlanting.id },
      { kind: "planting" as const, id: b.tomato.id },
      { kind: "harvest" as const, id: b.tomato.id },
      { kind: "observation" as const, id: "00000000-0000-4000-8000-000000000000" },
    ]) {
      expect(
        await errorMessage(
          createPost(b.contributorId, b.organizationId, { body: "Look", links: [link] }),
        ),
      ).toBe(LINK_INVALID);
    }
  });

  it("locks a link for readers who can't see its garden, and drops it when the record goes", async () => {
    const b = await board();
    const harvest = await createHarvest(b.managerId, b.tomato.id, {
      harvestedAt: "2026-06-10T12:00:00.000Z",
      yieldQuantity: "2.5",
      yieldUnit: "kg",
      photos: [],
    });
    const post = await createPost(b.managerId, b.organizationId, {
      body: "First pick",
      links: [{ kind: "harvest", id: harvest.id }],
    });
    expect(post.links[0]).toMatchObject({
      kind: "harvest",
      locked: false,
      recordId: harvest.id,
      plantingId: b.tomato.id,
      yieldQuantity: "2.5",
      yieldUnit: "kg",
    });

    await fixtures.hideGardenFromRole(b.garden.id, "Viewer");
    const forViewer = await getPost(b.viewerId, post.id);
    expect(forViewer.links).toEqual([{ id: post.links[0]!.id, kind: "harvest", locked: true }]);

    await deleteHarvest(b.managerId, harvest.id);
    expect((await getPost(b.managerId, post.id)).links).toEqual([]);
  });

  it("uses each upload once, and only the uploader's", async () => {
    const b = await board();
    const photoId = await uploadPhoto(b.contributorId, b.organizationId);

    expect(
      await errorStatus(
        createPost(b.managerId, b.organizationId, { body: "Mine?", photoIds: [photoId] }),
      ),
    ).toBe(404);
    await createPost(b.contributorId, b.organizationId, { body: "Once", photoIds: [photoId] });
    expect(
      await errorStatus(
        createPost(b.contributorId, b.organizationId, { body: "Twice", photoIds: [photoId] }),
      ),
    ).toBe(404);
  });

  it("stops anyone writing more than 10 posts and replies a minute", async () => {
    const b = await board();
    const post = await createPost(b.contributorId, b.organizationId, { body: "1" });
    for (let i = 2; i <= 9; i += 1) {
      await createPost(b.contributorId, b.organizationId, { body: String(i) });
    }
    await createReply(b.contributorId, post.id, "10");

    expect(await errorStatus(createReply(b.contributorId, post.id, "11"))).toBe(429);
    expect(await errorStatus(createPost(b.managerId, b.organizationId, { body: "Fine" }))).toBe(
      undefined,
    );
  });
});

describe("editing and deleting posts", () => {
  it("lets the author change the text, photos, and links, marking it edited", async () => {
    const b = await board();
    const keep = await uploadPhoto(b.contributorId, b.organizationId);
    const drop = await uploadPhoto(b.contributorId, b.organizationId);
    const post = await createPost(b.contributorId, b.organizationId, {
      body: "Before",
      photoIds: [keep, drop],
      links: [{ kind: "planting", id: b.tomato.id }],
    });
    const added = await uploadPhoto(b.contributorId, b.organizationId);

    const changed = await updatePost(b.contributorId, post.id, {
      body: "After",
      photoIds: [added, keep],
      links: [],
    });

    expect(changed.body).toBe("After");
    expect(changed.editedAt).not.toBeNull();
    expect(changed.photos.map((photo) => photo.storedFileId)).toEqual([added, keep]);
    expect(changed.links).toEqual([]);
    expect(await fileExists(drop)).toBe(false);
  });

  it("keeps a link by its id when its author can no longer see the record", async () => {
    const b = await board();
    const post = await createPost(b.contributorId, b.organizationId, {
      body: "Look",
      links: [{ kind: "planting", id: b.tomato.id }],
    });
    const otherPost = await createPost(b.managerId, b.organizationId, {
      body: "Mine",
      links: [{ kind: "planting", id: b.tomato.id }],
    });
    const otherGarden = await fixtures.organizationGarden(b.organizationId, b.managerId);
    const otherBed = await addBed(b.managerId, otherGarden.id, { name: "Bed B" });
    const kale = await createPlanting(b.managerId, otherBed.id, {
      cropName: "Kale",
      plantedAt: "2026-03-15T12:00:00.000Z",
      initialQuantity: "1",
      initialQuantityUnit: "plants",
    });
    await fixtures.hideGardenFromRole(b.garden.id, "Contributor");
    const locked = (await getPost(b.contributorId, post.id)).links[0]!;
    expect(locked).toEqual({ id: locked.id, kind: "planting", locked: true });

    const changed = await updatePost(b.contributorId, post.id, {
      links: [{ kind: "planting", id: kale.id }, { linkId: locked.id }],
    });

    const forManager = await getPost(b.managerId, changed.id);
    expect(forManager.links.map((link) => link.locked || link.recordId)).toEqual([
      kale.id,
      b.tomato.id,
    ]);
    expect(
      await errorStatus(
        updatePost(b.contributorId, post.id, { links: [{ linkId: otherPost.links[0]!.id }] }),
      ),
    ).toBe(400);
  });

  it("keeps everyone else from editing, and lets only moderators delete others' posts", async () => {
    const b = await board();
    const post = await createPost(b.contributorId, b.organizationId, { body: "Mine" });
    const otherContributorId = await fixtures.user("Ana", "Lee");
    await fixtures.member(b.organizationId, otherContributorId, "Contributor");

    expect(await errorStatus(updatePost(b.managerId, post.id, { body: "No" }))).toBe(403);
    expect(await errorStatus(deletePost(otherContributorId, post.id))).toBe(403);
    expect(await errorStatus(deletePost(b.viewerId, post.id))).toBe(403);

    await deletePost(b.managerId, post.id);
    expect(await errorStatus(getPost(b.contributorId, post.id))).toBe(404);
  });

  it("deletes a post's replies and photo files with it", async () => {
    const b = await board();
    const photoId = await uploadPhoto(b.contributorId, b.organizationId);
    const post = await createPost(b.contributorId, b.organizationId, {
      body: "Gone soon",
      photoIds: [photoId],
    });
    const reply = await createReply(b.managerId, post.id, "Nice");

    await deletePost(b.contributorId, post.id);

    expect(await fileExists(photoId)).toBe(false);
    expect(await errorStatus(updateReply(b.managerId, reply.id, "Still?"))).toBe(404);
  });

  it("lists every photo on the board, newest post first", async () => {
    const b = await board();
    const older = await uploadPhoto(b.contributorId, b.organizationId);
    await createPost(b.contributorId, b.organizationId, { body: "Old", photoIds: [older] });
    const newer = await uploadPhoto(b.managerId, b.organizationId);
    await createPost(b.managerId, b.organizationId, { body: "New", photoIds: [newer] });

    const photos = await listBoardPhotos(b.viewerId, b.organizationId, PAGE);

    expect(photos.items.map((photo) => photo.storedFileId)).toEqual([newer, older]);
    expect(await errorStatus(listBoardPhotos(b.outsiderId, b.organizationId, PAGE))).toBe(404);
  });
});

describe("replies", () => {
  it("lists them oldest first, shows the latest on the post, and lets authors edit them", async () => {
    const b = await board();
    const post = await createPost(b.managerId, b.organizationId, { body: "Question?" });
    const first = await createReply(b.contributorId, post.id, "First");
    const second = await createReply(b.managerId, post.id, "Second");

    const replies = await listReplies(b.viewerId, post.id, PAGE);
    expect(replies.items.map((reply) => reply.body)).toEqual(["First", "Second"]);
    expect(await getPost(b.viewerId, post.id)).toMatchObject({
      replyCount: 2,
      latestReply: { id: second.id, body: "Second" },
    });

    const edited = await updateReply(b.contributorId, first.id, "First, changed");
    expect(edited).toMatchObject({ body: "First, changed", actions: ["edit", "delete"] });
    expect(edited.editedAt).not.toBeNull();
    expect(await errorStatus(updateReply(b.managerId, first.id, "No"))).toBe(403);
  });

  it("lets a moderator delete anyone's reply, and others only their own", async () => {
    const b = await board();
    const post = await createPost(b.managerId, b.organizationId, { body: "Question?" });
    const reply = await createReply(b.contributorId, post.id, "Answer");
    const otherContributorId = await fixtures.user("Ana", "Lee");
    await fixtures.member(b.organizationId, otherContributorId, "Contributor");

    expect(await errorStatus(deleteReply(otherContributorId, reply.id))).toBe(403);
    await deleteReply(b.managerId, reply.id);
    expect((await getPost(b.managerId, post.id)).replyCount).toBe(0);
  });
});
