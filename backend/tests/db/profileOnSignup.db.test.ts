import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { profile } from "../../src/db/schema/index.js";
import { supabaseAdmin } from "../../src/lib/supabase.js";

// The handle_new_user trigger (drizzle/0002) creates a profile whenever Auth creates a user.
const createdUserIds: string[] = [];

async function createUser(email: string, userMetadata?: Record<string, unknown>) {
  const result = await supabaseAdmin.auth.admin.createUser({
    email,
    password: "Password1",
    email_confirm: true,
    user_metadata: userMetadata,
  });
  if (result.data.user) createdUserIds.push(result.data.user.id);
  return result;
}

async function authUserExists(email: string) {
  const rows = await db.execute(sql`select 1 from auth.users where email = ${email}`);
  return rows.length > 0;
}

afterEach(async () => {
  // Deleting the Auth user cascades to its profile.
  for (const id of createdUserIds.splice(0)) {
    await supabaseAdmin.auth.admin.deleteUser(id);
  }
});

describe("profile on signup", () => {
  it("creates a profile with the trimmed names", async () => {
    const { data, error } = await createUser(`signup-${randomUUID()}@example.com`, {
      first_name: "  Maya ",
      last_name: " Lopez  ",
    });
    expect(error).toBeNull();

    const rows = await db.select().from(profile).where(eq(profile.id, data.user!.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ firstName: "Maya", lastName: "Lopez" });
  });

  it.each([
    ["missing", {}],
    ["blank", { first_name: "Maya", last_name: "   " }],
    ["null", { first_name: null, last_name: "Lopez" }],
  ])("rejects the signup when a name is %s", async (_case, userMetadata) => {
    const email = `signup-${randomUUID()}@example.com`;

    const { data, error } = await createUser(email, userMetadata);

    expect(error).not.toBeNull();
    expect(data.user).toBeNull();
    expect(await authUserExists(email)).toBe(false);
  });
});
