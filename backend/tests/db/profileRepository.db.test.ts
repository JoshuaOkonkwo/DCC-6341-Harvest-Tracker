import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { profile } from "../../src/db/schema/index.js";
import { supabaseAdmin } from "../../src/lib/supabase.js";
import {
  createProfileIfMissing,
  findProfileById,
} from "../../src/repositories/profileRepository.js";

const createdUserIds: string[] = [];

// The handle_new_user trigger (drizzle/0002) creates the profile when Auth creates the user.
async function createUser() {
  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email: `profile-${randomUUID()}@example.com`,
    password: "Password1",
    email_confirm: true,
    user_metadata: { first_name: "Maya", last_name: "Lopez" },
  });
  if (error || !data.user) throw error ?? new Error("Failed to create test user");
  createdUserIds.push(data.user.id);
  return data.user.id;
}

afterEach(async () => {
  for (const id of createdUserIds.splice(0)) {
    await supabaseAdmin.auth.admin.deleteUser(id);
  }
});

describe("findProfileById", () => {
  it("finds the profile the trigger created", async () => {
    const userId = await createUser();

    const found = await findProfileById(userId);

    expect(found).toMatchObject({ id: userId, firstName: "Maya", lastName: "Lopez" });
  });

  it("returns null for an unknown id", async () => {
    expect(await findProfileById(randomUUID())).toBeNull();
  });
});

describe("createProfileIfMissing", () => {
  it("returns the existing profile unchanged instead of overwriting it", async () => {
    const userId = await createUser();

    const result = await createProfileIfMissing(userId, "Other", "Name");

    expect(result.created).toBe(false);
    expect(result.profile).toMatchObject({ id: userId, firstName: "Maya", lastName: "Lopez" });
  });

  it("recreates a missing profile", async () => {
    const userId = await createUser();
    await db.delete(profile).where(eq(profile.id, userId));

    const result = await createProfileIfMissing(userId, "Maya", "Lopez");

    expect(result.created).toBe(true);
    expect(await findProfileById(userId)).toMatchObject({ firstName: "Maya", lastName: "Lopez" });
  });

  it("creates exactly one profile when called concurrently", async () => {
    const userId = await createUser();
    await db.delete(profile).where(eq(profile.id, userId));

    const results = await Promise.all([
      createProfileIfMissing(userId, "Maya", "Lopez"),
      createProfileIfMissing(userId, "Maya", "Lopez"),
    ]);

    expect(results.map((r) => r.created).sort()).toEqual([false, true]);
    const rows = await db.select().from(profile).where(eq(profile.id, userId));
    expect(rows).toHaveLength(1);
  });
});
