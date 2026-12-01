import { Ionicons } from "@react-native-vector-icons/ionicons";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/button";
import { ConfirmPanel } from "@/components/ui/confirm-panel";
import { ErrorNote } from "@/components/ui/error-note";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { OptionsMenu, type MenuOption } from "@/components/ui/options-menu";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { Palette } from "@/constants/palette";
import { getOrganization } from "@/features/organizations/api";
import { useAction } from "@/hooks/use-action";
import { leaveFlash } from "@/hooks/use-flash";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";

import { createReply, deleteReply, getPost, listReplies, updateReply } from "./api";
import { boardFlashKey } from "./board-screen";
import { authorName, MAX_REPLY_LENGTH, postedWhen } from "./format";
import { Byline, MoreButton, PostCard } from "./post-card";
import type { DiscussionReply } from "./types";

// One post in full, then its replies, oldest first, like a class comment thread. Those who can post
// reply from a field kept above the keyboard; they edit and delete their own replies there, and
// moderators delete anyone's.
export function PostScreen({ postId }: { postId: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const loadPost = useCallback(() => getPost(postId), [postId]);
  const post = useResource(loadPost);
  const organizationId = post.data?.organizationId;
  const loadOrganization = useCallback(
    () => (organizationId ? getOrganization(organizationId) : Promise.resolve(undefined)),
    [organizationId],
  );
  const organization = useResource(loadOrganization);
  const loadPage = useCallback((cursor?: string) => listReplies(postId, { cursor }), [postId]);
  const replies = usePagedResource(loadPage);
  // Replies written here that the loaded pages don't hold yet, since the newest come last.
  const [written, setWritten] = useState<DiscussionReply[]>([]);
  const [editing, setEditing] = useState<DiscussionReply>();

  const { reload: reloadPost } = post;
  const { reload: reloadReplies } = replies;
  const refresh = useCallback(() => {
    reloadPost();
    reloadReplies();
  }, [reloadPost, reloadReplies]);
  useRefreshOnFocus(refresh);

  const canPost = organization.data?.capabilities.includes("post_discussion") ?? false;
  const now = new Date();

  if (!post.data) {
    return (
      <Screen>
        {post.error ? (
          <LoadFailed message={post.error.message} onRetry={post.reload} />
        ) : (
          <LoadingNote label="Loading post…" />
        )}
      </Screen>
    );
  }

  const loaded = replies.items ?? [];
  const shown = [...loaded, ...written.filter((reply) => !loaded.some((r) => r.id === reply.id))];
  const boardKey = boardFlashKey(post.data.organizationId);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={styles.page}
    >
      <Screen refresh={[post, replies]}>
        <PostCard
          post={post.data}
          now={now}
          variant="full"
          onEdit={() => router.push(`/discussion-posts/${postId}/edit`)}
          onDeleted={() => {
            leaveFlash(boardKey, "Post deleted.");
            router.back();
          }}
        />
        <SectionHeader title="Replies" />
        {replies.error && !replies.items ? (
          <LoadFailed message={replies.error.message} onRetry={replies.reload} />
        ) : !replies.items ? (
          <LoadingNote label="Loading replies…" />
        ) : (
          <>
            {shown.length === 0 ? (
              <Text style={styles.muted}>
                {canPost ? "No replies yet. Be the first." : "No replies yet."}
              </Text>
            ) : null}
            {shown.map((reply) => (
              <ReplyRow
                key={reply.id}
                reply={reply}
                now={now}
                onEdit={() => setEditing(reply)}
                onDeleted={() => {
                  setWritten((list) => list.filter((r) => r.id !== reply.id));
                  refresh();
                }}
              />
            ))}
            {replies.moreError ? <ErrorNote message={replies.moreError} /> : null}
            {replies.hasMore ? (
              <Button
                label="Show more replies"
                variant="secondary"
                loading={replies.loadingMore}
                onPress={replies.showMore}
              />
            ) : null}
          </>
        )}
      </Screen>
      {canPost ? (
        <ReplyBar
          key={editing?.id ?? "new"}
          bottomInset={insets.bottom}
          editing={editing}
          onCancelEdit={() => setEditing(undefined)}
          onSaved={(reply, isNew) => {
            if (isNew) setWritten((list) => [...list, reply]);
            setEditing(undefined);
            refresh();
          }}
          postId={postId}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}

function ReplyRow({
  reply,
  now,
  onEdit,
  onDeleted,
}: {
  reply: DiscussionReply;
  now: Date;
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const [menu, setMenu] = useState<"closed" | "open" | "delete">("closed");
  const removing = useAction();
  const name = authorName(reply.author);

  const options: MenuOption[] = [];
  if (reply.actions.includes("edit")) {
    options.push({
      label: "Edit reply",
      onPress: () => {
        setMenu("closed");
        onEdit();
      },
    });
  }
  if (reply.actions.includes("delete")) {
    options.push({
      label: "Delete reply",
      destructive: true,
      onPress: () => {
        removing.clearError();
        setMenu("delete");
      },
    });
  }

  async function remove() {
    if (await removing.run(() => deleteReply(reply.id))) {
      setMenu("closed");
      onDeleted();
    }
  }

  return (
    <View style={styles.reply} testID={`reply-${reply.id}`}>
      <Byline
        name={name}
        author={reply.author}
        when={postedWhen(reply.createdAt, now)}
        edited={reply.editedAt !== null}
      >
        {options.length > 0 ? (
          <MoreButton label={`Options for ${name}'s reply`} onPress={() => setMenu("open")} />
        ) : null}
      </Byline>
      <Text style={styles.replyBody} selectable>
        {reply.body}
      </Text>
      {options.length > 0 ? (
        <OptionsMenu
          visible={menu !== "closed"}
          onClose={() => setMenu("closed")}
          title="Reply"
          options={options}
        >
          {menu === "delete" ? (
            <>
              <ConfirmPanel
                question="Delete this reply? This can't be undone."
                confirmLabel="Yes, delete"
                confirmAccessibilityLabel="Yes, delete this reply"
                cancelAccessibilityLabel="Keep this reply"
                busy={removing.busy}
                onConfirm={remove}
                onCancel={() => setMenu("open")}
              />
              {removing.error ? <ErrorNote message={removing.error} /> : null}
            </>
          ) : undefined}
        </OptionsMenu>
      ) : null}
    </View>
  );
}

// The reply field at the bottom of the page, above the keyboard. Editing a reply loads it here,
// with Cancel to go back to writing a new one.
function ReplyBar({
  postId,
  editing,
  bottomInset,
  onCancelEdit,
  onSaved,
}: {
  postId: string;
  editing: DiscussionReply | undefined;
  bottomInset: number;
  onCancelEdit: () => void;
  onSaved: (reply: DiscussionReply, isNew: boolean) => void;
}) {
  const [text, setText] = useState(editing?.body ?? "");
  const saving = useAction();
  const body = text.trim();

  async function send() {
    if (!body) return;
    let saved: DiscussionReply | undefined;
    const ok = await saving.run(async () => {
      saved = editing ? await updateReply(editing.id, body) : await createReply(postId, body);
    });
    if (ok && saved) {
      setText("");
      onSaved(saved, !editing);
    }
  }

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(bottomInset, 8) }]}>
      {editing ? (
        <View style={styles.editingRow}>
          <Text style={styles.editingText}>Editing your reply</Text>
          <Pressable accessibilityRole="button" hitSlop={8} onPress={onCancelEdit}>
            <Text style={styles.cancel}>Cancel</Text>
          </Pressable>
        </View>
      ) : null}
      {saving.error ? <ErrorNote message={saving.error} /> : null}
      <View style={styles.inputRow}>
        <TextInput
          accessibilityLabel={editing ? "Your reply" : "Add a reply"}
          placeholder="Add a reply…"
          placeholderTextColor={Palette.secondaryText}
          value={text}
          onChangeText={setText}
          maxLength={MAX_REPLY_LENGTH}
          multiline
          editable={!saving.busy}
          style={styles.input}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={editing ? "Save reply" : "Send reply"}
          accessibilityState={{ disabled: !body || saving.busy }}
          disabled={!body || saving.busy}
          onPress={send}
          style={({ pressed }) => [
            styles.send,
            (!body || saving.busy) && styles.sendDisabled,
            pressed && styles.pressed,
          ]}
        >
          {saving.busy ? (
            <ActivityIndicator color={Palette.white} />
          ) : (
            <Ionicons name={editing ? "checkmark" : "send"} size={18} color={Palette.white} />
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Palette.pageBackground },
  muted: { color: Palette.secondaryText, fontSize: 14 },
  reply: {
    gap: 8,
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: 14,
  },
  replyBody: { color: Palette.forest, fontSize: 14, lineHeight: 21 },
  bar: {
    gap: 6,
    paddingHorizontal: 12,
    paddingTop: 8,
    backgroundColor: Palette.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.border,
  },
  editingRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  editingText: { color: Palette.secondaryText, fontSize: 13 },
  cancel: { color: Palette.actionGreen, fontSize: 13, fontWeight: "600" },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.pageBackground,
    color: Palette.forest,
    fontSize: 15,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Palette.actionGreen,
  },
  sendDisabled: { opacity: 0.4 },
  pressed: { opacity: 0.7 },
});
