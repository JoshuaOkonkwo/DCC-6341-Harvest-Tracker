import { createClient } from "@supabase/supabase-js";
import { config } from "../config.js";

// Uses the secret key, which bypasses RLS. Server-side only — used for Storage signed URLs
// and verifying access tokens. Never expose this client or its key to the mobile app.
export const supabaseAdmin = createClient(config.SUPABASE_URL, config.SUPABASE_SECRET_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

// Only for User Authentication
export const supabaseAuth = createClient(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});
