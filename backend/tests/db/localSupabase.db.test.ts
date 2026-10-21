import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { profile } from "../../src/db/schema/index.js";
import { supabaseAdmin } from "../../src/lib/supabase.js";

// Smoke tests that the local stack is up and matches what the app expects.
describe("local Supabase", () => {
  it("has the Drizzle migrations applied", async () => {
    await expect(db.select().from(profile).limit(1)).resolves.toBeInstanceOf(Array);
  });

  it("creates and deletes Auth users", async () => {
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: `smoke-${randomUUID()}@example.com`,
      password: "Password1",
      email_confirm: true,
      user_metadata: { first_name: "Smoke", last_name: "Test" },
    });
    expect(error).toBeNull();

    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(data.user!.id);
    expect(deleteError).toBeNull();
  });

  it("has a private photos bucket", async () => {
    const { data, error } = await supabaseAdmin.storage.getBucket("photos");

    expect(error).toBeNull();
    expect(data?.public).toBe(false);
  });
});
