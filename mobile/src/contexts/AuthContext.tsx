import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";

import { supabase } from "@/lib/supabase";
import { ApiError } from "@/lib/api";
import { getMyProfile, initializeMyProfile } from "@/services/profile";

type ProfileStatus = "idle" | "loading" | "ready" | "error";

type AuthContextType = {
  session: Session | null;
  isLoading: boolean;
  profileStatus: ProfileStatus;
  retryProfile: () => void;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  // undefined = initial Supabase session has not loaded yet
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  // The status is tagged with the user it was checked for, so it reads as "idle" while signed
  // out, or while a newly signed-in user's profile hasn't been checked yet.
  const [profileCheck, setProfileCheck] = useState<{
    userId: string;
    status: ProfileStatus;
  } | null>(null);

  const [retryCount, setRetryCount] = useState(0);

  // 1. Listen for Supabase authentication changes.
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (
        event === "INITIAL_SESSION" ||
        event === "SIGNED_IN" ||
        event === "SIGNED_OUT" ||
        event === "TOKEN_REFRESHED" ||
        event === "USER_UPDATED"
      ) {
        setSession(nextSession);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // 2. Check/create the application profile.
  const userId = session?.user.id;
  const profileStatus: ProfileStatus =
    userId && profileCheck?.userId === userId ? profileCheck.status : "idle";

  useEffect(() => {
    if (!userId) {
      return;
    }
    const checkedUserId = userId;

    let cancelled = false;

    async function ensureProfile() {
      setProfileCheck({ userId: checkedUserId, status: "loading" });

      try {
        // First check whether the profile already exists.
        try {
          await getMyProfile();
        } catch (error) {
          // Only create a profile if the backend says
          // the profile is missing.
          if (!(error instanceof ApiError) || error.status !== 404) {
            throw error;
          }

          const metadata = session!.user.user_metadata;

          const firstName = metadata?.first_name;
          const lastName = metadata?.last_name;

          if (
            typeof firstName !== "string" ||
            !firstName.trim() ||
            typeof lastName !== "string" ||
            !lastName.trim()
          ) {
            throw new Error("Missing account information required to create profile.");
          }

          // POST /api/v1/me is idempotent.
          await initializeMyProfile({
            firstName: firstName.trim(),
            lastName: lastName.trim(),
          });
        }

        if (!cancelled) {
          setProfileCheck({ userId: checkedUserId, status: "ready" });
        }
      } catch (error) {
        console.error("Profile initialization failed:", error);

        if (!cancelled) {
          setProfileCheck({ userId: checkedUserId, status: "error" });
        }
      }
    }

    void ensureProfile();

    return () => {
      cancelled = true;
    };
  }, [userId, retryCount, session]);

  function retryProfile() {
    setRetryCount((count) => count + 1);
  }

  return (
    <AuthContext.Provider
      value={{
        session: session ?? null,
        isLoading: session === undefined,
        profileStatus,
        retryProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }

  return context;
}
