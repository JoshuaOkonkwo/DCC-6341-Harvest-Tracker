import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { garden, gardenBed, organization, planting } from "../../src/db/schema/index.js";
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
    .values({
      organizationType: "standard",
      name: "Garden Club",
      createdByUserId: userId,
      ownerUserId: userId,
    })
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
      .values({
        gardenId: personalGarden.id,
        name: "Bed A",
        createdByUserId: userId,
      })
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
      .values({
        gardenId: personalGarden.id,
        name: "Bed A",
        createdByUserId: userId,
      })
      .returning();
    if (!bed) throw new Error("Failed to create test bed");

    await db.delete(garden).where(eq(garden.id, personalGarden.id));

    const remaining = await db.select().from(gardenBed).where(eq(gardenBed.id, bed.id));
    expect(remaining).toHaveLength(0);
  });
});

describe("bed grid size", () => {
  const checkViolation = "23514";

  async function insertBed(userId: string, size: { gridRows?: number; gridColumns?: number }) {
    const personalGarden = await createPersonalGarden(userId);
    const [created] = await db
      .insert(gardenBed)
      .values({ gardenId: personalGarden.id, name: "Bed A", createdByUserId: userId, ...size })
      .returning();
    return created;
  }

  it("is 5 by 5 unless the bed says otherwise", async () => {
    const userId = await createUser();

    expect(await insertBed(userId, {})).toMatchObject({ gridRows: 5, gridColumns: 5 });
  });

  it.each([
    ["the smallest grid", { gridRows: 1, gridColumns: 1 }],
    ["the largest grid", { gridRows: 13, gridColumns: 13 }],
    ["a grid that isn't square", { gridRows: 4, gridColumns: 6 }],
  ])("allows %s", async (_label, size) => {
    const userId = await createUser();

    expect(await insertBed(userId, size)).toMatchObject(size);
  });

  it.each([
    ["no rows", { gridRows: 0 }],
    ["more rows than the largest grid", { gridRows: 14 }],
    ["no columns", { gridColumns: 0 }],
    ["more columns than the largest grid", { gridColumns: 14 }],
    ["a negative size", { gridRows: -1 }],
  ])("refuses %s", async (_label, size) => {
    const userId = await createUser();

    expect(await pgErrorCode(insertBed(userId, size))).toBe(checkViolation);
  });
});

describe("planting cells", () => {
  const checkViolation = "23514";
  const notNullViolation = "23502";
  const uniqueViolation = "23505";

  async function bedFor(userId: string) {
    const personalGarden = await createPersonalGarden(userId);
    const [bed] = await db
      .insert(gardenBed)
      .values({ gardenId: personalGarden.id, name: "Bed A", createdByUserId: userId })
      .returning();
    if (!bed) throw new Error("Failed to create test bed");
    return bed;
  }

  function insertPlanting(
    userId: string,
    bedId: string,
    extra: Partial<typeof planting.$inferInsert>,
  ) {
    return db
      .insert(planting)
      .values({
        gardenBedId: bedId,
        cropName: "Tomato",
        plantedAt: new Date("2026-03-15T12:00:00Z"),
        initialQuantity: "6",
        initialQuantityUnit: "plants",
        createdByUserId: userId,
        ...extra,
      } as typeof planting.$inferInsert)
      .returning();
  }

  it("belong to every planting", async () => {
    const userId = await createUser();
    const bed = await bedFor(userId);

    const codes = await Promise.all([
      pgErrorCode(insertPlanting(userId, bed.id, {})),
      pgErrorCode(insertPlanting(userId, bed.id, { gridRow: 1 })),
      pgErrorCode(insertPlanting(userId, bed.id, { gridColumn: 1 })),
    ]);

    expect(codes).toEqual([notNullViolation, notNullViolation, notNullViolation]);
  });

  it.each([
    ["row 0", { gridRow: 0, gridColumn: 1 }],
    ["column 0", { gridRow: 1, gridColumn: 0 }],
    ["a negative row", { gridRow: -1, gridColumn: 1 }],
  ])("start at 1, so %s is refused", async (_label, position) => {
    const userId = await createUser();
    const bed = await bedFor(userId);

    expect(await pgErrorCode(insertPlanting(userId, bed.id, position))).toBe(checkViolation);
  });

  it("can't put two unfinished plantings in the same cell of one bed", async () => {
    const userId = await createUser();
    const bed = await bedFor(userId);
    await insertPlanting(userId, bed.id, { gridRow: 2, gridColumn: 3 });

    const code = await pgErrorCode(insertPlanting(userId, bed.id, { gridRow: 2, gridColumn: 3 }));

    expect(code).toBe(uniqueViolation);
  });

  it("lets a completed planting keep a cell that a new one has taken", async () => {
    const userId = await createUser();
    const bed = await bedFor(userId);
    const done = { gridRow: 2, gridColumn: 3, status: "completed" as const, endedAt: new Date() };
    await insertPlanting(userId, bed.id, done);
    await insertPlanting(userId, bed.id, done);

    const [current] = await insertPlanting(userId, bed.id, { gridRow: 2, gridColumn: 3 });

    expect(current?.gridRow).toBe(2);
  });

  it("lets two beds use the same cell", async () => {
    const userId = await createUser();
    const first = await bedFor(userId);
    const second = await bedFor(userId);
    await insertPlanting(userId, first.id, { gridRow: 1, gridColumn: 1 });

    const [other] = await insertPlanting(userId, second.id, { gridRow: 1, gridColumn: 1 });

    expect(other?.gardenBedId).toBe(second.id);
  });
});
