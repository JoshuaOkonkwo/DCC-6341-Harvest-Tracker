// An organization's discussion board (see "Discussion board" in docs/api.md).

export type DiscussionAuthor = { userId: string; firstName: string; lastName: string };

// What the caller may do with a post or reply.
export type DiscussionAction = "edit" | "delete";

export type DiscussionReply = {
  id: string;
  postId: string;
  author: DiscussionAuthor;
  body: string;
  createdAt: string;
  editedAt: string | null;
  actions: DiscussionAction[];
};

export type DiscussionPhoto = { storedFileId: string; url: string | null };

export type LinkKind = "planting" | "observation" | "harvest";

// A link to a record in a garden the caller can see.
export type OpenLink = {
  id: string;
  kind: LinkKind;
  locked: false;
  recordId: string;
  plantingId: string;
  cropName: string;
  variety: string | null;
  bedName: string;
  gardenName: string;
  // When it was planted, observed, or harvested.
  date: string;
  // Only on a harvest.
  yieldQuantity: string | null;
  yieldUnit: string | null;
};

// A link to a record in a garden the caller can't see: only what kind of record it is.
export type LockedLink = { id: string; kind: LinkKind; locked: true };

export type DiscussionLink = OpenLink | LockedLink;

export type DiscussionPost = {
  id: string;
  organizationId: string;
  author: DiscussionAuthor;
  body: string;
  createdAt: string;
  editedAt: string | null;
  photos: DiscussionPhoto[];
  links: DiscussionLink[];
  replyCount: number;
  latestReply: DiscussionReply | null;
  actions: DiscussionAction[];
};

// A photo on the board's Photos page.
export type BoardPhoto = {
  storedFileId: string;
  postId: string;
  url: string | null;
  createdAt: string;
};

// A record to link a post to, as sent.
export type LinkTarget = { kind: LinkKind; id: string };

// A link sent when changing a post: a new one, or one the post already has, kept by its id. Kept
// links stay even when the author can no longer see the record.
export type LinkChange = LinkTarget | { linkId: string };
