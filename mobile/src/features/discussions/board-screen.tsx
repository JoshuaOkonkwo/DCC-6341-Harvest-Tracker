import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/ui/error-note";
import { FLOATING_BUTTON_SPACE, FloatingButton } from "@/components/ui/floating-button";
import { LoadFailed } from "@/components/ui/load-failed";
import { LoadingNote } from "@/components/ui/loading-note";
import { Screen } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { SuccessNote } from "@/components/ui/success-note";
import { Palette } from "@/constants/palette";
import { getOrganization } from "@/features/organizations/api";
import { useFlash } from "@/hooks/use-flash";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useRefreshOnFocus } from "@/hooks/use-refresh-on-focus";
import { useResource } from "@/hooks/use-resource";

import { listPosts } from "./api";
import { PostCard } from "./post-card";

// The key for messages meant for an organization's discussion board.
export function boardFlashKey(organizationId: string) {
  return `discussion:${organizationId}`;
}

// An organization's discussion board, laid out like Google Classroom's Stream: the posts, newest
// first, with a floating pencil button for those who can post. It updates when it's opened,
// when the person comes back to it, and when they pull it down; nothing is pushed.
export function BoardScreen({ organizationId }: { organizationId: string }) {
  const router = useRouter();
  const loadOrganization = useCallback(() => getOrganization(organizationId), [organizationId]);
  const organization = useResource(loadOrganization);
  const loadPage = useCallback(
    (cursor?: string) => listPosts(organizationId, { cursor }),
    [organizationId],
  );
  const posts = usePagedResource(loadPage);
  const flash = useFlash(boardFlashKey(organizationId));
  // Said here, since deleting a post from the board doesn't leave it.
  const [done, setDone] = useState<string>();
  const note = done ?? flash.message;
  useRefreshOnFocus(posts.reload);

  const canPost = organization.data?.capabilities.includes("post_discussion") ?? false;
  const now = new Date();
  const compose = () => router.push(`/organizations/${organizationId}/discussion/new`);

  return (
    <View style={styles.page}>
      <Screen refresh={[posts, organization]}>
        {note ? <SuccessNote message={note} /> : null}

        <SectionHeader
          title="Posts"
          link={{
            label: "Photos",
            accessibilityLabel: "See every photo on the board",
            onPress: () => router.push(`/organizations/${organizationId}/discussion/photos`),
          }}
        />

        {posts.error && !posts.items ? (
          <LoadFailed message={posts.error.message} onRetry={posts.reload} />
        ) : !posts.items ? (
          <LoadingNote label="Loading posts…" />
        ) : (
          <>
            {posts.error ? (
              <LoadFailed message={posts.error.message} onRetry={posts.reload} />
            ) : null}
            {posts.items.length === 0 ? (
              <Text style={styles.empty}>
                {canPost
                  ? "Nothing here yet. Share a photo, a question, or how the garden is doing."
                  : "Nothing here yet. Posts from members show up here."}
              </Text>
            ) : null}
            {posts.items.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                now={now}
                variant="board"
                onOpen={() => router.push(`/discussion-posts/${post.id}`)}
                onEdit={() => router.push(`/discussion-posts/${post.id}/edit`)}
                onDeleted={() => {
                  setDone("Post deleted.");
                  posts.reload();
                }}
              />
            ))}
            {posts.moreError ? <ErrorNote message={posts.moreError} /> : null}
            {posts.hasMore ? (
              <Button
                label="Show more posts"
                variant="secondary"
                loading={posts.loadingMore}
                onPress={posts.showMore}
              />
            ) : null}
          </>
        )}
        {canPost ? <View style={styles.fabSpace} /> : null}
      </Screen>
      {canPost ? <FloatingButton icon="create" label="New post" onPress={compose} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  fabSpace: { height: FLOATING_BUTTON_SPACE },
  empty: { color: Palette.secondaryText, fontSize: 14, lineHeight: 21 },
});
