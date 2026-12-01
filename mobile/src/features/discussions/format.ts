import type { DiscussionAuthor, DiscussionLink, LinkKind, LinkTarget, OpenLink } from "./types";

// The most a post can carry, as the API allows.
export const MAX_POST_LENGTH = 2000;
export const MAX_REPLY_LENGTH = 1000;
export const MAX_POST_PHOTOS = 4;
export const MAX_POST_LINKS = 3;

export function authorName(author: DiscussionAuthor) {
  return `${author.firstName} ${author.lastName}`.trim();
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

// When a post or reply was written, short: "Just now", "12 min ago", "3 hr ago", "Yesterday",
// "Nov 30", or "Nov 30, 2025" from another year. `at` is an ISO 8601 timestamp.
export function postedWhen(at: string, now: Date) {
  const date = new Date(at);
  const elapsed = now.getTime() - date.getTime();
  if (elapsed < MINUTE) return "Just now";
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`;
  if (sameDay(date, now)) return `${Math.floor(elapsed / HOUR)} hr ago`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay(date, yesterday)) return "Yesterday";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

const KIND_NAMES: Record<LinkKind, string> = {
  planting: "Planting",
  observation: "Observation",
  harvest: "Harvest",
};

export function kindName(kind: LinkKind) {
  return KIND_NAMES[kind];
}

function shortDay(at: string) {
  return new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function crop(link: { cropName: string; variety: string | null }) {
  return link.variety ? `${link.cropName} (${link.variety})` : link.cropName;
}

// A link card's first line: what the record is. "Tomato (Roma)", "Observation of Tomato (Roma)",
// "Harvest of Tomato, 2.5 kg".
export function linkTitle(link: OpenLink) {
  if (link.kind === "planting") return crop(link);
  if (link.kind === "observation") return `Observation of ${crop(link)}`;
  const amount =
    link.yieldQuantity && link.yieldUnit ? `, ${link.yieldQuantity} ${link.yieldUnit}` : "";
  return `Harvest of ${crop(link)}${amount}`;
}

// Its second line: where, and when. "Bed A, School garden, Nov 30".
export function linkDetail(link: OpenLink) {
  return `${link.bedName}, ${link.gardenName}, ${shortDay(link.date)}`;
}

// What a link to a garden the reader can't see says instead of the record's name.
export function lockedLabel(kind: LinkKind) {
  return `${kindName(kind)} in a garden you can't see`;
}

// Where a link opens. Observations and harvests are shown on their planting's page.
export function linkRoute(link: OpenLink) {
  return `/plantings/${link.plantingId}` as const;
}

// The same record linked twice is refused by the API, so the composer doesn't offer it.
export function sameTarget(a: LinkTarget, b: LinkTarget) {
  return a.kind === b.kind && a.id === b.id;
}

// A saved link as something the composer can send back unchanged. A locked one can't be sent:
// the person editing can't see it, so it's dropped (see the composer).
export function targetOf(link: DiscussionLink): LinkTarget | undefined {
  return link.locked ? undefined : { kind: link.kind, id: link.recordId };
}
