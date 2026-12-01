import { Ionicons } from "@react-native-vector-icons/ionicons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { ExpandableText } from "@/components/ui/expandable-text";
import { OptionsMenu, type MenuOption } from "@/components/ui/options-menu";
import { Palette } from "@/constants/palette";
import { Avatar } from "@/features/activities/activity-visuals";
import { PhotoThumb } from "@/features/photos/photo-thumb";
import { PhotoViewer } from "@/features/photos/photo-viewer";
import type { ViewablePhoto } from "@/features/photos/types";
import { useAction } from "@/hooks/use-action";

import { deletePost } from "./api";
import { authorName, linkDetail, linkRoute, linkTitle, lockedLabel, postedWhen } from "./format";
import type { DiscussionLink, DiscussionPhoto, DiscussionPost, DiscussionReply } from "./types";

const THUMB = 64;

type PostCardProps = {
  post: DiscussionPost;
  now: Date;
  // On the board: the text folds after a few lines, and the footer shows the latest reply and opens
  // the post. On the post's own page: the whole text, and no footer (the replies follow it).
  variant: "board" | "full";
  onOpen?: () => void;
  onEdit: () => void;
  onDeleted: () => void;
};

// A post, as in Google Classroom's Stream: who wrote it and when, its text, its photos (the first
// large), its links to garden records, and on the board how many replies it has with the latest.
// Its author can edit and delete it from "⋯", and moderators can delete it.
export function PostCard({ post, now, variant, onOpen, onEdit, onDeleted }: PostCardProps) {
  const name = authorName(post.author);
  return (
    <View style={styles.card} testID={`post-${post.id}`}>
      <Byline
        name={name}
        author={post.author}
        when={postedWhen(post.createdAt, now)}
        edited={post.editedAt !== null}
      >
        <PostMenu post={post} name={name} onEdit={onEdit} onDeleted={onDeleted} />
      </Byline>
      {variant === "board" ? (
        <ExpandableText text={post.body} lines={6} style={styles.body} />
      ) : (
        <Text style={styles.body} selectable>
          {post.body}
        </Text>
      )}
      <PostPhotos photos={post.photos} authorId={post.author.userId} />
      {post.links.length > 0 ? (
        <View style={styles.links}>
          {post.links.map((link) => (
            <LinkCard key={link.id} link={link} />
          ))}
        </View>
      ) : null}
      {variant === "board" && onOpen ? <Footer post={post} now={now} onOpen={onOpen} /> : null}
    </View>
  );
}

type BylineProps = {
  name: string;
  author: DiscussionPost["author"];
  when: string;
  edited: boolean;
  children?: React.ReactNode;
};

// The initials, the name, and when, with "Edited" after a change. children go on the right, such
// as the "⋯" button.
export function Byline({ name, author, when, edited, children }: BylineProps) {
  return (
    <View style={styles.byline}>
      <Avatar firstName={author.firstName} lastName={author.lastName} />
      <View style={styles.bylineText}>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.when}>{edited ? `${when}, edited` : when}</Text>
      </View>
      {children}
    </View>
  );
}

// "⋯" and the menu it opens: Edit for the author, Delete for the author or a moderator, which asks
// first.
function PostMenu({
  post,
  name,
  onEdit,
  onDeleted,
}: {
  post: DiscussionPost;
  name: string;
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const [menu, setMenu] = useState<"closed" | "open" | "delete">("closed");
  const removing = useAction();
  if (post.actions.length === 0) return null;

  const options: MenuOption[] = [];
  if (post.actions.includes("edit")) {
    options.push({
      label: "Edit post",
      onPress: () => {
        setMenu("closed");
        onEdit();
      },
    });
  }
  if (post.actions.includes("delete")) {
    options.push({
      label: "Delete post",
      destructive: true,
      onPress: () => {
        removing.clearError();
        setMenu("delete");
      },
    });
  }

  async function remove() {
    if (await removing.run(() => deletePost(post.id))) {
      setMenu("closed");
      onDeleted();
    }
  }

  return (
    <>
      <MoreButton label={`Options for ${name}'s post`} onPress={() => setMenu("open")} />
      <OptionsMenu
        visible={menu !== "closed"}
        onClose={() => setMenu("closed")}
        title="Post"
        options={options}
      >
        {menu === "delete" ? (
          <>
            <ConfirmPanel
              question="Delete this post? Its replies and photos are deleted too. This can't be undone."
              confirmLabel="Yes, delete"
              confirmAccessibilityLabel="Yes, delete this post"
              cancelAccessibilityLabel="Keep this post"
              busy={removing.busy}
              onConfirm={remove}
              onCancel={() => setMenu("open")}
            />
            {removing.error ? <ErrorNote message={removing.error} /> : null}
          </>
        ) : undefined}
      </OptionsMenu>
    </>
  );
}

// The "⋯" that opens a post's or reply's options.
export function MoreButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.more, pressed && styles.pressed]}
    >
      <Ionicons name="ellipsis-horizontal" size={20} color={Palette.secondaryText} />
    </Pressable>
  );
}

// The first photo large, the rest as small squares under it. Any of them opens them all full size,
// starting there.
function PostPhotos({ photos, authorId }: { photos: DiscussionPhoto[]; authorId: string }) {
  const [open, setOpen] = useState<number>();
  if (photos.length === 0) return null;
  const viewable: ViewablePhoto[] = photos.map((photo) => ({
    id: photo.storedFileId,
    url: photo.url,
    caption: null,
    uploadedByUserId: authorId,
  }));
  const label = (index: number) => `Post photo ${index + 1}`;
  const [first, ...rest] = viewable;

  return (
    <View style={styles.photos}>
      {first ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${label(0)}`}
          onPress={() => setOpen(0)}
          style={({ pressed }) => [styles.large, pressed && styles.pressed]}
        >
          {first.url ? (
            <Image source={{ uri: first.url }} style={styles.largeImage} contentFit="cover" />
          ) : (
            <View style={styles.missing}>
              <Text style={styles.missingText}>Not available</Text>
            </View>
          )}
        </Pressable>
      ) : null}
      {rest.length > 0 ? (
        <View style={styles.thumbs}>
          {rest.map((photo, index) => (
            <PhotoThumb
              key={photo.id}
              photo={photo}
              size={THUMB}
              label={label(index + 1)}
              onPress={() => setOpen(index + 1)}
            />
          ))}
        </View>
      ) : null}
      {open !== undefined ? (
        <PhotoViewer
          photos={viewable}
          startIndex={open}
          label={label}
          onClose={() => setOpen(undefined)}
        />
      ) : null}
    </View>
  );
}

// A link to a planting, observation, or harvest, opening its planting. One in a garden the reader
// can't see says only what kind of record it is, and doesn't open.
function LinkCard({ link }: { link: DiscussionLink }) {
  const router = useRouter();
  if (link.locked) {
    return (
      <View style={[styles.link, styles.lockedLink]} accessible>
        <Ionicons name="lock-closed-outline" size={18} color={Palette.secondaryText} />
        <Text style={styles.lockedText}>{lockedLabel(link.kind)}</Text>
      </View>
    );
  }
  const title = linkTitle(link);
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Open ${title}`}
      onPress={() => router.push(linkRoute(link))}
      style={({ pressed }) => [styles.link, pressed && styles.linkPressed]}
    >
      <Ionicons name={LINK_ICONS[link.kind]} size={18} color={Palette.deepGreen} />
      <View style={styles.linkText}>
        <Text style={styles.linkTitle} numberOfLines={2}>
          {title}
        </Text>
        <Text style={styles.linkDetail} numberOfLines={1}>
          {linkDetail(link)}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={Palette.subtleIcon} />
    </Pressable>
  );
}

const LINK_ICONS = {
  planting: "leaf-outline",
  observation: "eye-outline",
  harvest: "basket-outline",
} as const;

// Under a post on the board: how many replies, the latest one, and a field-like button to reply,
// which opens the post.
function Footer({ post, now, onOpen }: { post: DiscussionPost; now: Date; onOpen: () => void }) {
  return (
    <View style={styles.footer}>
      {post.replyCount > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`See all ${post.replyCount} ${post.replyCount === 1 ? "reply" : "replies"}`}
          hitSlop={6}
          onPress={onOpen}
        >
          <Text style={styles.replyCount}>
            {post.replyCount === 1 ? "1 reply" : `${post.replyCount} replies`}
          </Text>
        </Pressable>
      ) : null}
      {post.latestReply ? <ReplyPreview reply={post.latestReply} now={now} /> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add a reply"
        onPress={onOpen}
        style={({ pressed }) => [styles.replyBox, pressed && styles.pressed]}
      >
        <Text style={styles.replyPlaceholder}>Add a reply…</Text>
      </Pressable>
    </View>
  );
}

function ReplyPreview({ reply, now }: { reply: DiscussionReply; now: Date }) {
  return (
    <View style={styles.preview}>
      <Avatar firstName={reply.author.firstName} lastName={reply.author.lastName} />
      <View style={styles.previewText}>
        <Text style={styles.previewName} numberOfLines={1}>
          {`${authorName(reply.author)}  `}
          <Text style={styles.when}>{postedWhen(reply.createdAt, now)}</Text>
        </Text>
        <Text style={styles.previewBody} numberOfLines={2}>
          {reply.body}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: 16,
    gap: 12,
  },
  byline: { flexDirection: "row", alignItems: "center", gap: 10 },
  bylineText: { flex: 1, gap: 1 },
  name: { color: Palette.forest, fontSize: 15, fontWeight: "700" },
  when: { color: Palette.secondaryText, fontSize: 12, fontWeight: "400" },
  more: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.7 },
  body: { color: Palette.forest, fontSize: 15, lineHeight: 22 },
  photos: { gap: 8 },
  large: {
    width: "100%",
    aspectRatio: 4 / 3,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: Palette.paleGreen,
  },
  largeImage: { width: "100%", height: "100%" },
  missing: { flex: 1, alignItems: "center", justifyContent: "center" },
  missingText: { color: Palette.secondaryText, fontSize: 12 },
  thumbs: { flexDirection: "row", gap: 8 },
  links: { gap: 8 },
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: Palette.paleGreen,
  },
  linkPressed: { backgroundColor: Palette.border },
  linkText: { flex: 1, gap: 2 },
  linkTitle: { color: Palette.deepGreen, fontSize: 14, fontWeight: "600" },
  linkDetail: { color: Palette.secondaryText, fontSize: 12 },
  lockedLink: { backgroundColor: Palette.pageBackground },
  lockedText: { flex: 1, color: Palette.secondaryText, fontSize: 13 },
  footer: {
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.border,
    paddingTop: 12,
  },
  replyCount: { color: Palette.deepGreen, fontSize: 13, fontWeight: "600" },
  preview: { flexDirection: "row", gap: 10 },
  previewText: { flex: 1, gap: 2 },
  previewName: { color: Palette.forest, fontSize: 13, fontWeight: "600" },
  previewBody: { color: Palette.forest, fontSize: 14, lineHeight: 20 },
  replyBox: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.pageBackground,
  },
  replyPlaceholder: { color: Palette.secondaryText, fontSize: 14 },
});
