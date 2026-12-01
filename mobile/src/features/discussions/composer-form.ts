import type { PickedPhoto } from "@/features/plantings/photo-picker";

import { MAX_POST_LENGTH, MAX_POST_LINKS, MAX_POST_PHOTOS, sameTarget } from "./format";
import type { DiscussionPhoto, LinkChange, LinkTarget } from "./types";

// A photo in the composer: one already on the post (editing), or one chosen on this device that
// uploads when the post is saved.
export type ComposerPhoto =
  { kind: "saved"; photo: DiscussionPhoto } | { kind: "picked"; photo: PickedPhoto };

// A link in the composer, with what its card says. savedId is set for a link already on the post.
// target is null for a saved link to a garden the person can't see any more: it's kept by its id.
export type ComposerLink = {
  key: string;
  savedId?: string;
  target: LinkTarget | null;
  title: string;
  detail?: string;
};

export type ComposerValues = { body: string; photos: ComposerPhoto[]; links: ComposerLink[] };

// What's wrong with the post, or undefined when it can be saved. A post needs text, even with
// photos, as in Google Classroom.
export function validateComposer(values: ComposerValues) {
  const body = values.body.trim();
  if (!body) return "Write something to post.";
  if (body.length > MAX_POST_LENGTH) return `Keep it to ${MAX_POST_LENGTH} characters.`;
  if (values.photos.length > MAX_POST_PHOTOS) return `Add up to ${MAX_POST_PHOTOS} photos.`;
  if (values.links.length > MAX_POST_LINKS) return `Link up to ${MAX_POST_LINKS} records.`;
  return undefined;
}

// Whether another link can be added: there's room, and it isn't already linked.
export function canAddLink(links: ComposerLink[], target: LinkTarget) {
  if (links.length >= MAX_POST_LINKS) return false;
  return !links.some((link) => link.target && sameTarget(link.target, target));
}

// The links a new post is written with. A new post has no saved links.
export function newLinkTargets(links: ComposerLink[]) {
  return links.flatMap((link) => (link.target ? [link.target] : []));
}

// The links to send when changing a post: saved ones kept by their id, so a locked link survives,
// and new ones by what they point at.
export function linksToSend(links: ComposerLink[]): LinkChange[] {
  return links.flatMap((link): LinkChange[] =>
    link.savedId ? [{ linkId: link.savedId }] : link.target ? [link.target] : [],
  );
}
