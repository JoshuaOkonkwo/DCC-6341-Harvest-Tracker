import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { supabaseAdmin } from "../../src/lib/supabase.js";
import { errorHandler } from "../../src/middleware/errorHandler.js";
import { requireAuth } from "../../src/middleware/requireAuth.js";

const app = express();
app.use(requireAuth);
app.get("/whoami", (req, res) => {
  res.json({ userId: req.user?.id });
});
app.use(errorHandler);

let userId: string;
let accessToken: string;

beforeAll(async () => {
  const email = `auth-${randomUUID()}@example.com`;
  const password = "Password1";

  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { first_name: "Maya", last_name: "Lopez" },
  });
  if (error || !data.user) throw error ?? new Error("Failed to create test user");
  userId = data.user.id;

  // Sign in the way the mobile app does: publishable key, email and password.
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!publishableKey) throw new Error("`supabase status` reported no publishable key");
  const client = createClient(process.env.SUPABASE_URL ?? "", publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error || !signIn.data.session) throw signIn.error ?? new Error("Sign-in failed");
  accessToken = signIn.data.session.access_token;
});

afterAll(async () => {
  if (userId) await supabaseAdmin.auth.admin.deleteUser(userId);
});

describe("requireAuth with real Supabase tokens", () => {
  it("accepts a signed-in user's access token", async () => {
    const res = await request(app).get("/whoami").set("Authorization", `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ userId });
  });

  it("rejects a token whose user id was changed", async () => {
    // Same header and signature, different `sub`: an impersonation attempt.
    const [header, payload, signature] = accessToken.split(".");
    const claims = JSON.parse(Buffer.from(payload ?? "", "base64url").toString());
    const forged = Buffer.from(JSON.stringify({ ...claims, sub: randomUUID() })).toString(
      "base64url",
    );

    const res = await request(app)
      .get("/whoami")
      .set("Authorization", `Bearer ${header}.${forged}.${signature}`);

    expect(res.status).toBe(401);
  });

  it("rejects the publishable key used as a token", async () => {
    const res = await request(app)
      .get("/whoami")
      .set("Authorization", `Bearer ${process.env.SUPABASE_PUBLISHABLE_KEY}`);

    expect(res.status).toBe(401);
  });
});
