import { Stack, useLocalSearchParams } from "expo-router";

import { PostScreen } from "@/features/discussions/post-screen";

export default function PostRoute() {
  const { postId } = useLocalSearchParams<{ postId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Post" }} />
      <PostScreen postId={postId} />
    </>
  );
}
