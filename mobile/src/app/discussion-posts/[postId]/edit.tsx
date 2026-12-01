import { Stack, useLocalSearchParams } from "expo-router";

import { EditPostScreen } from "@/features/discussions/composer-screen";

export default function EditPostRoute() {
  const { postId } = useLocalSearchParams<{ postId: string }>();

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Edit post" }} />
      <EditPostScreen postId={postId} />
    </>
  );
}
