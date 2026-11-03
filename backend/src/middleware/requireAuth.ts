import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import type { RequestHandler } from "express";
import { supabaseAdmin } from "../lib/supabase.js";

// Verifies the Supabase access token sent as `Authorization: Bearer <token>` and sets
// req.user. getClaims checks the signature locally against the project's cached public
// signing key. Every rejected token gets the same 401, so responses never say why.
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const [scheme, token, ...rest] = req.headers.authorization?.trim().split(/\s+/) ?? [];
  if (scheme?.toLowerCase() !== "bearer" || !token || rest.length > 0) {
    throw unauthorized();
  }

  const { data, error } = await supabaseAdmin.auth.getClaims(token);
  // getClaims returns, rather than throws, when Supabase can't be reached (e.g. while fetching
  // the signing key). The token may be fine, so answer 503 instead of telling the client to
  // sign in again.
  if (isAuthRetryableFetchError(error)) {
    throw Object.assign(new Error("Authentication service unavailable"), {
      status: 503,
      cause: error,
    });
  }
  const userId = data?.claims.sub;
  if (error || !userId) {
    throw unauthorized();
  }

  req.user = { id: userId };
  next();
};

function unauthorized() {
  return Object.assign(new Error("Authentication required"), { status: 401 });
}
