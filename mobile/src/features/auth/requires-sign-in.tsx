import { Redirect } from "expo-router";
import { useEffect, type ReactNode } from "react";

import { useAuth } from "@/contexts/AuthContext";

type RequiresSignInProps = {
  // This page's own address, to come back to after signing in. It must be listed in
  // lib/pending-destination.ts.
  destination: string;
  children: ReactNode;
};

// For a page that a link from outside the app can open. These sit outside the root layout's guards,
// which would send a signed-out person away and lose the link. Signed out, this remembers the page
// and sends them to the landing page, which says why. After they sign in, the root layout brings them
// back here. It only decides who sees the page: the API still checks what they can do on it.
export function RequiresSignIn({ destination, children }: RequiresSignInProps) {
  const { session, rememberDestination, forgetDestination } = useAuth();
  const signedIn = !!session;

  useEffect(() => {
    if (signedIn) forgetDestination();
    else rememberDestination(destination);
  }, [signedIn, destination, rememberDestination, forgetDestination]);

  if (!signedIn) return <Redirect href="/" />;
  return children;
}
