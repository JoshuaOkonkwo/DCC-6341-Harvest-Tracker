import type { RequestHandler } from "express";
import { supabaseAdmin } from "../lib/supabase.js";

// Verifies the Supabase access token sent as `Authorization: Bearer <token>` and sets
// req.user. getClaims checks the signature locally against the project's cached public
// signing key. Every failure is the same 401, so responses never say why a token was rejected.
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const [scheme, token, ...rest] = req.headers.authorization?.trim().split(/\s+/) ?? [];
  if (scheme?.toLowerCase() !== "bearer" || !token || rest.length > 0) {
    throw unauthorized();
  }

  const { data, error } = await supabaseAdmin.auth.getClaims(token);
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
