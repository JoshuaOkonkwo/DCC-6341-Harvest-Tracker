import { createClient, isAuthRetryableFetchError } from "@supabase/supabase-js";

import { config } from "../config.js";
import { httpError } from "./httpError.js";
import { supabaseAdmin } from "./supabase.js";

// Whether the password is the user's current one. It signs in with a client of its own, never
// supabaseAdmin, which would then send the user's token instead of the secret key. The session the
// sign-in makes is signed out again straight away.
export async function isCurrentPassword(userId: string, password: string) {
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId);
  if (error) throw unavailableOr(error);
  const email = data.user.email;
  if (!email) return false;

  const client = createClient(config.SUPABASE_URL, config.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) {
    if (signIn.error.code === "invalid_credentials") return false;
    throw unavailableOr(signIn.error);
  }
  // Only this session: the account's other sessions go when the account is deleted.
  await client.auth.signOut({ scope: "local" });
  return true;
}

// Soft-deletes the Supabase login: the auth.users row stays, so the profile that points at it does
// too, but its sessions end and its email is scrambled, which frees the email for a new sign-up.
export async function softDeleteLogin(userId: string) {
  const { error } = await supabaseAdmin.auth.admin.deleteUser(userId, true);
  if (error) throw unavailableOr(error);
}

function unavailableOr(error: Error) {
  if (isAuthRetryableFetchError(error)) {
    return Object.assign(httpError(503, "Authentication service unavailable"), { cause: error });
  }
  return error;
}
