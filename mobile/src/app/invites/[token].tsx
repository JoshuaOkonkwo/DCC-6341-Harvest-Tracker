import { Stack, useLocalSearchParams } from "expo-router";

import { RequiresSignIn } from "@/features/auth/requires-sign-in";
import { invitePath } from "@/features/organizations/invite-link";
import { InviteScreen } from "@/features/organizations/invite-screen";

// Where a shared invite link lands, and where a typed code goes once it's checked. Shared links hold
// this address, so it can't move.
export default function InviteRoute() {
  const { token } = useLocalSearchParams<{ token: string }>();

  return (
    <RequiresSignIn destination={invitePath(token)}>
      <Stack.Screen options={{ headerShown: true, title: "Invite" }} />
      <InviteScreen token={token} />
    </RequiresSignIn>
  );
}
