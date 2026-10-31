import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { garden, gardenBed, organization } from "../../src/db/schema/index.js";
import { supabaseAdmin } from "../../src/lib/supabase.js";

const createdUserIds: string[] = [];
const createdGardenIds: string[] = [];
const createdOrganizationIds: string[] = [];

// The handle_new_user trigger (drizzle/0002) creates the profile when Auth creates the user.
async function createUser() {
  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email: `garden-${randomUUID()}@example.com`,
    password: "Password1",
    email_confirm: true,
    user_metadata: { first_name: "Maya", last_name: "Lopez" },
  });
  if (error || !data.user) throw error ?? new Error("Failed to create test user");
  createdUserIds.push(data.user.id);
  return data.user.id;
}

async function createPersonalGarden(userId: string) {
  const [created] = await db
    .insert(garden)
    .values({ ownerUserId: userId, name: "Back yard", createdByUserId: userId })
    .returning();
  if (!created) throw new Error("Failed to create test garden");
  createdGardenIds.push(created.id);
  return created;
}

async function createOrganization(userId: string) {
  const [created] = await db
    .insert(organization)
    .values({ organizationType: "standard", name: "Garden Club", createdByUserId: userId })
    .returning();
  if (!created) throw new Error("Failed to create test organization");
  createdOrganizationIds.push(created.id);
  return created;
}

// Drizzle wraps driver errors, so the Postgres error code is on the cause.
async function pgErrorCode(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return (error as { cause?: { code?: string } }).cause?.code;
  }
  return undefined;
}

afterEach(async () => {
  // Gardens first (this cascades to their beds), because a profile can't be deleted while a
  // garden still references it.
  const gardenIds = createdGardenIds.splice(0);
  if (gardenIds.length > 0) {
    await db.delete(garden).where(inArray(garden.id, gardenIds));
  }
  const organizationIds = createdOrganizationIds.splice(0);
  if (organizationIds.length > 0) {
    await db.delete(organization).where(inArray(organization.id, organizationIds));
  }
  for (const id of createdUserIds.splice(0)) {
    await supabaseAdmin.auth.admin.deleteUser(id);
  }
});

describe("gardens", () => {
  it("can be owned by an organization", async () => {
    const userId = await createUser();
    const org = await createOrganization(userId);

    const [created] = await db
      .insert(garden)
      .values({ organizationId: org.id, name: "School garden", createdByUserId: userId })
      .returning();
    if (!created) throw new Error("Failed to create test garden");
    createdGardenIds.push(created.id);

    expect(created.organizationId).toBe(org.id);
    expect(created.ownerUserId).toBeNull();
  });

  it("must have exactly one owner", async () => {
    const userId = await createUser();
    const org = await createOrganization(userId);
    const checkViolation = "23514";

    const neither = await pgErrorCode(
      db.insert(garden).values({ name: "Nobody's", createdByUserId: userId }),
    );
    const both = await pgErrorCode(
      db.insert(garden).values({
        ownerUserId: userId,
        organizationId: org.id,
        name: "Everybody's",
        createdByUserId: userId,
      }),
    );

    expect(neither).toBe(checkViolation);
    expect(both).toBe(checkViolation);
  });
});

describe("garden beds", () => {
  it("gives each bed in a personal garden its own qr_identifier", async () => {
    const userId = await createUser();
    const personalGarden = await createPersonalGarden(userId);

    const beds = await db
      .insert(gardenBed)
      .values([
        { gardenId: personalGarden.id, name: "Bed A", createdByUserId: userId },
        { gardenId: personalGarden.id, name: "Bed A", createdByUserId: userId },
      ])
      .returning();

    expect(beds).toHaveLength(2);
    expect(beds[0]?.qrIdentifier).toBeTruthy();
    expect(beds[1]?.qrIdentifier).toBeTruthy();
    expect(beds[0]?.qrIdentifier).not.toBe(beds[1]?.qrIdentifier);
  });

  it("never reuses a qr_identifier, so a QR code can't point at two beds", async () => {
    const userId = await createUser();
    const personalGarden = await createPersonalGarden(userId);
    const [first] = await db
      .insert(gardenBed)
      .values({ gardenId: personalGarden.id, name: "Bed A", createdByUserId: userId })
      .returning();
    const uniqueViolation = "23505";

    const code = await pgErrorCode(
      db.insert(gardenBed).values({
        gardenId: personalGarden.id,
        name: "Bed B",
        qrIdentifier: first?.qrIdentifier,
        createdByUserId: userId,
      }),
    );

    expect(first).toBeDefined();
    expect(code).toBe(uniqueViolation);
  });

  it("always have a qr_identifier", async () => {
    const userId = await createUser();
    const personalGarden = await createPersonalGarden(userId);
    const notNullViolation = "23502";

    const code = await pgErrorCode(
      db.insert(gardenBed).values({
        gardenId: personalGarden.id,
        name: "Bed A",
        qrIdentifier: sql`null`,
        createdByUserId: userId,
      }),
    );

    expect(code).toBe(notNullViolation);
  });

  it("are deleted along with their garden", async () => {
    const userId = await createUser();
    const personalGarden = await createPersonalGarden(userId);
    const [bed] = await db
      .insert(gardenBed)
      .values({ gardenId: personalGarden.id, name: "Bed A", createdByUserId: userId })
      .returning();
    if (!bed) throw new Error("Failed to create test bed");

    await db.delete(garden).where(eq(garden.id, personalGarden.id));

    const remaining = await db.select().from(gardenBed).where(eq(gardenBed.id, bed.id));
    expect(remaining).toHaveLength(0);
  });
});

describe("garden bed grid positions", () => {
  const checkViolation = "23514";
  const uniqueViolation = "23505";

  it("are empty until a bed is placed", async () => {
    const userId = await createUser();
    const personalGarden = await createPersonalGarden(userId);

    const [bed] = await db
      .insert(gardenBed)
      .values({ gardenId: personalGarden.id, name: "Bed A", createdByUserId: userId })
      .returning();

    expect(bed?.gridRow).toBeNull();
    expect(bed?.gridColumn).toBeNull();
  });

  it("let any number of unplaced beds share a garden", async () => {
    const userId = await createUser();
    const personalGarden = await createPersonalGarden(userId);

    const beds = await db
      .insert(gardenBed)
      .values([
        { gardenId: personalGarden.id, name: "Bed A", createdByUserId: userId },
        { gardenId: personalGarden.id, name: "Bed B", createdByUserId: userId },
      ])
      .returning();

    expect(beds).toHaveLength(2);
  });

  it("can't put two beds in the same cell of one garden", async () => {
    const userId = await createUser();
    const personalGarden = await createPersonalGarden(userId);
    await db.insert(gardenBed).values({
      gardenId: personalGarden.id,
      name: "Bed A",
      gridRow: 2,
      gridColumn: 3,
      createdByUserId: userId,
    });

    const code = await pgErrorCode(
      db.insert(gardenBed).values({
        gardenId: personalGarden.id,
        name: "Bed B",
        gridRow: 2,
        gridColumn: 3,
        createdByUserId: userId,
      }),
    );

    expect(code).toBe(uniqueViolation);
  });

  it("let beds in different gardens use the same cell", async () => {
    const userId = await createUser();
    const first = await createPersonalGarden(userId);
    const second = await createPersonalGarden(userId);

    const beds = await db
      .insert(gardenBed)
      .values([
        { gardenId: first.id, name: "Bed A", gridRow: 1, gridColumn: 1, createdByUserId: userId },
        { gardenId: second.id, name: "Bed A", gridRow: 1, gridColumn: 1, createdByUserId: userId },
      ])
      .returning();

    expect(beds).toHaveLength(2);
  });

  it.each([
    ["a row without a column", { gridRow: 1 }],
    ["a column without a row", { gridColumn: 1 }],
  ])("must set row and column together, so %s is refused", async (_label, position) => {
    const userId = await createUser();
    const personalGarden = await createPersonalGarden(userId);

    const code = await pgErrorCode(
      db.insert(gardenBed).values({
        gardenId: personalGarden.id,
        name: "Bed A",
        ...position,
        createdByUserId: userId,
      }),
    );

    expect(code).toBe(checkViolation);
  });

  it.each([
    ["row 0", { gridRow: 0, gridColumn: 1 }],
    ["column 0", { gridRow: 1, gridColumn: 0 }],
    ["a negative row", { gridRow: -1, gridColumn: 1 }],
  ])("start at 1, so %s is refused", async (_label, position) => {
    const userId = await createUser();
    const personalGarden = await createPersonalGarden(userId);

    const code = await pgErrorCode(
      db.insert(gardenBed).values({
        gardenId: personalGarden.id,
        name: "Bed A",
        ...position,
        createdByUserId: userId,
      }),
    );

    expect(code).toBe(checkViolation);
  });
});
