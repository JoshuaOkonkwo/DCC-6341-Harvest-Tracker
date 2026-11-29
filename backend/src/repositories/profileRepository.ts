import { eq } from "drizzle-orm";

import { db } from "../db/index.js";
import { profile } from "../db/schema/index.js";

type Profile = typeof profile.$inferSelect;

export async function updateProfileById(id: string, firstName: string, lastName: string) {
  const [updated] = await db
    .update(profile)
    .set({ firstName, lastName, updatedAt: new Date() })
    .where(eq(profile.id, id))
    .returning();
  return updated ?? null;
}

export async function findProfileById(id: string): Promise<Profile | null> {
  const results: Profile[] = await db.select().from(profile).where(eq(profile.id, id)).limit(1);

  return results[0] ?? null;
}

export async function createProfileIfMissing(id: string, firstName: string, lastName: string) {
  const inserted = await db
    .insert(profile)
    .values({
      id,
      firstName,
      lastName,
    })
    .onConflictDoNothing({
      target: profile.id,
    })
    .returning();

  // If a row was returned, a new profile was created.
  if (inserted.length > 0) {
    return {
      profile: inserted[0],
      created: true,
    };
  }

  // Otherwise, the profile already existed.
  const [existingProfile] = await db.select().from(profile).where(eq(profile.id, id)).limit(1);

  if (!existingProfile) {
    throw new Error("Profile could not be retrieved.");
  }

  return {
    profile: existingProfile,
    created: false,
  };
}
