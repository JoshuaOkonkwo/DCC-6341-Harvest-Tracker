import { eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import {
  classroom,
  classroomMembership,
  garden,
  gardenBed,
  gardenPermission,
  harvest,
  organizationMembership,
  planting,
  profile,
} from "../../src/db/schema/index.js";
import { supabaseAdmin } from "../../src/lib/supabase.js";
import { deleteAccount } from "../../src/services/accountService.js";
import {
  listOrganizationMembers,
  reinstateMember,
} from "../../src/services/organizationMemberService.js";
import { addBed, nextCell } from "./support/beds.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

const PASSWORD = "Password1";

async function plantAndHarvest(userId: string, gardenId: string) {
  const bed = await addBed(userId, gardenId, { name: "Bed" });
  const [created] = await db
    .insert(planting)
    .values({
      gardenBedId: bed.id,
      ...nextCell(bed.id),
      cropName: "Basil",
      plantedAt: new Date("2026-05-01T12:00:00Z"),
      initialQuantity: "10",
      initialQuantityUnit: "plants",
      createdByUserId: userId,
    })
    .returning();
  const [recorded] = await db
    .insert(harvest)
    .values({
      plantingId: created!.id,
      recordedByUserId: userId,
      harvestedAt: new Date("2026-06-01T12:00:00Z"),
      yieldQuantity: "2",
      yieldUnit: "kg",
    })
    .returning();
  return { bed, planting: created!, harvest: recorded! };
}

async function personalGarden(userId: string) {
  const [created] = await db
    .insert(garden)
    .values({ ownerUserId: userId, createdByUserId: userId, name: "Back garden" })
    .returning();
  fixtures.trackGarden(created!.id);
  return created!;
}

async function emailOf(userId: string) {
  const { data } = await supabaseAdmin.auth.admin.getUserById(userId);
  return data.user!.email!;
}

async function loginIsDeleted(userId: string) {
  const rows = await db.execute<{ deleted: boolean }>(
    sql`select deleted_at is not null as deleted from auth.users where id = ${userId}`,
  );
  return rows[0]?.deleted ?? false;
}

describe("deleting an account", () => {
  it("anonymizes the profile, deletes personal gardens, ends memberships, and keeps organization records", async () => {
    const owner = await fixtures.user("Olive", "Owner");
    const leaver = await fixtures.user("Lee", "Leaver");
    const { organization } = await fixtures.organizationWithManager(owner, {
      organizationType: "educational",
    });
    const membership = await fixtures.member(organization.id, leaver, "Contributor");
    const shared = await fixtures.organizationGarden(organization.id, owner);
    const sharedRecords = await plantAndHarvest(leaver, shared.id);
    const [classOf] = await db
      .insert(classroom)
      .values({ organizationId: organization.id, name: "Biology", createdByUserId: owner })
      .returning();
    await db.insert(classroomMembership).values({
      classroomId: classOf!.id,
      organizationMembershipId: membership.id,
      role: "student",
    });
    await db.insert(gardenPermission).values({
      organizationMembershipId: membership.id,
      gardenId: shared.id,
      resourceRoleId: null,
    });
    const own = await personalGarden(leaver);
    const ownRecords = await plantAndHarvest(leaver, own.id);
    const email = await emailOf(leaver);

    await deleteAccount(leaver, PASSWORD);

    const [kept] = await db.select().from(profile).where(eq(profile.id, leaver));
    expect(kept).toMatchObject({ firstName: "Deleted", lastName: "user" });

    expect(await db.select().from(garden).where(eq(garden.id, own.id))).toHaveLength(0);
    expect(
      await db.select().from(gardenBed).where(eq(gardenBed.id, ownRecords.bed.id)),
    ).toHaveLength(0);

    const [sharedHarvest] = await db
      .select()
      .from(harvest)
      .where(eq(harvest.id, sharedRecords.harvest.id));
    expect(sharedHarvest?.recordedByUserId).toBe(leaver);
    expect(
      await db.select().from(planting).where(eq(planting.id, sharedRecords.planting.id)),
    ).toHaveLength(1);

    const [ended] = await db
      .select()
      .from(organizationMembership)
      .where(eq(organizationMembership.id, membership.id));
    expect(ended?.status).toBe("removed");
    expect(
      await db
        .select()
        .from(classroomMembership)
        .where(eq(classroomMembership.organizationMembershipId, membership.id)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(gardenPermission)
        .where(eq(gardenPermission.organizationMembershipId, membership.id)),
    ).toHaveLength(0);

    expect(await loginIsDeleted(leaver)).toBe(true);

    // The same email can sign up again, as a new account.
    const again = await supabaseAdmin.auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { first_name: "Lee", last_name: "Again" },
    });
    expect(again.error).toBeNull();
    expect(again.data.user!.id).not.toBe(leaver);
    await supabaseAdmin.auth.admin.deleteUser(again.data.user!.id);
  });

  it("refuses a wrong password and changes nothing", async () => {
    const user = await fixtures.user();
    const own = await personalGarden(user);

    await expect(deleteAccount(user, "not the password")).rejects.toMatchObject({
      status: 403,
      message: "That password isn't right.",
    });
    expect(await db.select().from(garden).where(eq(garden.id, own.id))).toHaveLength(1);
    expect(await loginIsDeleted(user)).toBe(false);
  });

  it("stops after five wrong passwords, even when the next one is right", async () => {
    const user = await fixtures.user();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(deleteAccount(user, `wrong-${attempt}`)).rejects.toMatchObject({ status: 403 });
    }

    await expect(deleteAccount(user, PASSWORD)).rejects.toMatchObject({ status: 429 });
    expect(await loginIsDeleted(user)).toBe(false);
  });

  it("refuses while the user owns an organization, naming it, before checking the password", async () => {
    const owner = await fixtures.user();
    const { organization } = await fixtures.organizationWithManager(owner);

    await expect(deleteAccount(owner, "not the password")).rejects.toMatchObject({
      status: 409,
      message: `Transfer ownership of ${organization.name} before deleting your account.`,
    });
    const [kept] = await db.select().from(profile).where(eq(profile.id, owner));
    expect(kept?.firstName).not.toBe("Deleted");
    expect(await loginIsDeleted(owner)).toBe(false);
  });

  it("works for someone with nothing but an account", async () => {
    const user = await fixtures.user();

    await deleteAccount(user, PASSWORD);

    expect(await loginIsDeleted(user)).toBe(true);
  });

  it("leaves a deleted person off the removed list, and won't reinstate them", async () => {
    const owner = await fixtures.user();
    const leaver = await fixtures.user();
    const quitter = await fixtures.user();
    const { organization } = await fixtures.organizationWithManager(owner);
    const deleted = await fixtures.member(organization.id, leaver);
    const left = await fixtures.member(organization.id, quitter, "Viewer", "removed");

    await deleteAccount(leaver, PASSWORD);

    const removed = await listOrganizationMembers(owner, organization.id, {
      limit: 20,
      status: "removed",
    });
    expect(removed.items.map((item) => item.membershipId)).toEqual([left.id]);
    await expect(reinstateMember(owner, deleted.id)).rejects.toMatchObject({ status: 409 });
  });
});
