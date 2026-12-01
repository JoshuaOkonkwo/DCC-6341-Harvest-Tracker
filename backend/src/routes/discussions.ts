import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { getAuthenticatedUserId } from "../lib/authUser.js";
import { pageOf, parseBody, parseId, parsePage } from "../lib/requestInput.js";
import { requireSomeField } from "../lib/validation.js";
import {
  createPost,
  createReply,
  deletePost,
  deleteReply,
  getPost,
  listBoardPhotos,
  listPosts,
  listReplies,
  startDiscussionPhotoUpload,
  updatePost,
  updateReply,
} from "../services/discussionService.js";

// An organization's discussion board: posts, their replies, and their photos. Mounted at /api/v1.
// Photo files go straight to Storage (see "File interface" in docs/api.md).

const MAX_PHOTOS = 4;
const MAX_LINKS = 3;

const postBodyField = z.string().trim().min(1).max(2000);
const replyBodyField = z.string().trim().min(1).max(1000);

const photoIdsField = z
  .array(z.uuid())
  .max(MAX_PHOTOS)
  .refine((ids) => new Set(ids).size === ids.length, "A photo can only be added once");

const linksField = z
  .array(z.strictObject({ kind: z.enum(["planting", "observation", "harvest"]), id: z.uuid() }))
  .max(MAX_LINKS)
  .refine(
    (links) => new Set(links.map((link) => `${link.kind}:${link.id}`)).size === links.length,
    "A record can only be linked once",
  );

// When changing a post, a link can also be one it already has, kept by its id.
const linkChangesField = z
  .array(
    z.union([
      z.strictObject({ kind: z.enum(["planting", "observation", "harvest"]), id: z.uuid() }),
      z.strictObject({ linkId: z.uuid() }),
    ]),
  )
  .max(MAX_LINKS)
  .refine(
    (links) =>
      new Set(links.map((link) => ("linkId" in link ? link.linkId : `${link.kind}:${link.id}`)))
        .size === links.length,
    "A record can only be linked once",
  );

const createPostBody = z.strictObject({
  body: postBodyField,
  photoIds: photoIdsField.optional(),
  links: linksField.optional(),
});

const updatePostBody = requireSomeField(
  z.strictObject({
    body: postBodyField.optional(),
    photoIds: photoIdsField.optional(),
    links: linkChangesField.optional(),
  }),
);

const replyBody = z.strictObject({ body: replyBodyField });

const startUploadBody = z.strictObject({
  filename: z.string().trim().min(1).max(255),
  mediaType: z.enum(["image/jpeg", "image/png"]),
  byteSize: z.number().int().positive().max(config.PHOTO_MAX_BYTES),
});

const router = Router();

router.get("/organizations/:organizationId/discussion-posts", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const organizationId = parseId(req.params.organizationId, "organization id");
  const page = await listPosts(userId, organizationId, parsePage(req.query));
  res.json(pageOf(page.items, page.next));
});

router.post("/organizations/:organizationId/discussion-posts", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const organizationId = parseId(req.params.organizationId, "organization id");
  const body = parseBody(createPostBody, req.body, "Invalid post");
  res.status(201).json(await createPost(userId, organizationId, body));
});

router.post("/organizations/:organizationId/discussion-photo-uploads", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const organizationId = parseId(req.params.organizationId, "organization id");
  const body = parseBody(startUploadBody, req.body, "Invalid photo details");
  res.status(201).json(await startDiscussionPhotoUpload(userId, organizationId, body));
});

router.get("/organizations/:organizationId/discussion-photos", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const organizationId = parseId(req.params.organizationId, "organization id");
  const page = await listBoardPhotos(userId, organizationId, parsePage(req.query));
  res.json(pageOf(page.items, page.next));
});

router.get("/discussion-posts/:postId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  res.json(await getPost(userId, parseId(req.params.postId, "post id")));
});

router.patch("/discussion-posts/:postId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const postId = parseId(req.params.postId, "post id");
  const changes = parseBody(updatePostBody, req.body, "Invalid post");
  res.json(await updatePost(userId, postId, changes));
});

router.delete("/discussion-posts/:postId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  await deletePost(userId, parseId(req.params.postId, "post id"));
  res.status(204).end();
});

router.get("/discussion-posts/:postId/replies", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const postId = parseId(req.params.postId, "post id");
  const page = await listReplies(userId, postId, parsePage(req.query));
  res.json(pageOf(page.items, page.next));
});

router.post("/discussion-posts/:postId/replies", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const postId = parseId(req.params.postId, "post id");
  const { body } = parseBody(replyBody, req.body, "Invalid reply");
  res.status(201).json(await createReply(userId, postId, body));
});

router.patch("/discussion-replies/:replyId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const replyId = parseId(req.params.replyId, "reply id");
  const { body } = parseBody(replyBody, req.body, "Invalid reply");
  res.json(await updateReply(userId, replyId, body));
});

router.delete("/discussion-replies/:replyId", async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  await deleteReply(userId, parseId(req.params.replyId, "reply id"));
  res.status(204).end();
});

export default router;
