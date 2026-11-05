import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import {
  removeGardenPermission,
  setGardenPermission,
} from "../../src/repositories/gardenPermissionRepository.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import {
  deleteGardenBed,
  getGardenBed,
  getGardenBedByQrIdentifier,
  listGardenBeds,
  updateGardenBed,
} from "../../src/services/gardenBedService.js";
import { createGarden, getGarden, updateGarden } from "../../src/services/gardenService.js";
import { addBed } from "./support/beds.js";
import { errorMessage, errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

const MISSING_ID = "00000000-0000-4000-8000-000000000000";

async function roleId(name: string) {
  const role = await findBuiltInRole(db, name);
  if (!role) throw new Error(`Built-in role ${name} is missing`);
  return role.id;
}

async function personalGardenSetup() {
  const ownerId = await fixtures.user("Maya", "Lopez");
  const garden = await createGarden(ownerId, { name: "Back yard" });
  fixtures.trackGarden(garden.id);
  return { ownerId, garden };
}

// An educational organization with a manager and one person in each of these roles.
async function organizationGardenSetup() {
  const managerId = await fixtures.user("Maya", "Lopez");
  const { organization } = await fixtures.organizationWithManager(managerId, {
    organizationType: "educational",
  });
  const people = {
    member: await fixtures.user("Sam", "Chen"),
    student: await fixtures.user("Stu", "Dent"),
    outsider: await fixtures.user("Sue", "Stranger"),
  };
  const memberMembership = await fixtures.member(organization.id, people.member, "Member");
  await fixtures.member(organization.id, people.student, "Student");
  const garden = await fixtures.organizationGarden(organization.id, managerId);
  return { organization, managerId, garden, memberMembership, ...people };
}

describe("createGardenBed", () => {
  it("lets the owner add a bed to their personal garden", async () => {
    const { ownerId, garden } = await personalGardenSetup();

    const bed = await addBed(ownerId, garden.id, { name: "Bed A", description: "Sunny" });

    expect(bed).toMatchObject({
      gardenId: garden.id,
      name: "Bed A",
      description: "Sunny",
      createdByUserId: ownerId,
    });
    expect(bed.qrIdentifier).toMatch(/^[0-9a-f-]{36}$/);
    expect(bed.capabilities).toContain("edit_bed");
  });

  it("allows beds to share a name, each with its own QR identifier", async () => {
    const { ownerId, garden } = await personalGardenSetup();

    const first = await addBed(ownerId, garden.id, { name: "Bed A" });
    const second = await addBed(ownerId, garden.id, { name: "Bed A" });

    expect(first.id).not.toBe(second.id);
    expect(first.qrIdentifier).not.toBe(second.qrIdentifier);
  });

  it("lets a manager add a bed to an organization garden", async () => {
    const { managerId, garden } = await organizationGardenSetup();

    const bed = await addBed(managerId, garden.id, { name: "Greenhouse bed" });

    expect(bed.gardenId).toBe(garden.id);
  });

  it("refuses people who can see the garden but can't create beds on it", async () => {
    const { member, garden, organization } = await organizationGardenSetup();
    const contributor = await fixtures.user("Priya", "Nair");
    const contributorMembership = await fixtures.member(organization.id, contributor, "Member");
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: contributorMembership.id,
      gardenId: garden.id,
      resourceRoleId: await roleId("Contributor"),
    });

    const asMember = await errorStatus(addBed(member, garden.id, { name: "Nope" }));
    const asContributor = await errorStatus(addBed(contributor, garden.id, { name: "Nope" }));

    expect([asMember, asContributor]).toEqual([403, 403]);
  });

  it("tells people who can't see the garden that it doesn't exist", async () => {
    const { student, outsider, garden } = await organizationGardenSetup();
    const { ownerId: someoneElse, garden: personal } = await personalGardenSetup();

    const statuses = await Promise.all([
      errorStatus(addBed(student, garden.id, { name: "Nope" })),
      errorStatus(addBed(outsider, garden.id, { name: "Nope" })),
      errorStatus(addBed(outsider, personal.id, { name: "Nope" })),
      errorStatus(addBed(someoneElse, MISSING_ID, { name: "Nope" })),
    ]);

    expect(statuses).toEqual([404, 404, 404, 404]);
  });
});

describe("getGardenBedByQrIdentifier", () => {
  it("finds the bed the code names, with what the caller may do", async () => {
    const { ownerId, garden } = await personalGardenSetup();
    const bed = await addBed(ownerId, garden.id, { name: "Bed A" });
    await addBed(ownerId, garden.id, { name: "Bed B" });

    const found = await getGardenBedByQrIdentifier(ownerId, bed.qrIdentifier);

    expect(found).toMatchObject({ id: bed.id, name: "Bed A", qrIdentifier: bed.qrIdentifier });
    expect(found.capabilities).toContain("edit_bed");
  });

  it("still finds the bed after it is renamed", async () => {
    const { ownerId, garden } = await personalGardenSetup();
    const bed = await addBed(ownerId, garden.id, { name: "Bed A" });
    await updateGardenBed(ownerId, bed.id, { name: "Raised bed" });

    const found = await getGardenBedByQrIdentifier(ownerId, bed.qrIdentifier);

    expect(found).toMatchObject({ id: bed.id, name: "Raised bed" });
  });

  it("still finds the bed after its description changes", async () => {
    const { ownerId, garden } = await personalGardenSetup();
    const bed = await addBed(ownerId, garden.id, { name: "Bed A" });
    await updateGardenBed(ownerId, bed.id, { description: "Shady" });

    const found = await getGardenBedByQrIdentifier(ownerId, bed.qrIdentifier);

    expect(found).toMatchObject({ id: bed.id, description: "Shady" });
  });

  it("stops finding a bed once it is deleted", async () => {
    const { ownerId, garden } = await personalGardenSetup();
    const bed = await addBed(ownerId, garden.id, { name: "Bed A" });
    await deleteGardenBed(ownerId, bed.id);

    expect(await errorStatus(getGardenBedByQrIdentifier(ownerId, bed.qrIdentifier))).toBe(404);
  });

  it("gives an organization member no more than their role, and no way to edit", async () => {
    const { managerId, member, garden } = await organizationGardenSetup();
    const bed = await addBed(managerId, garden.id, { name: "Bed A" });

    const found = await getGardenBedByQrIdentifier(member, bed.qrIdentifier);

    expect(found.id).toBe(bed.id);
    expect(found.capabilities).toEqual(["view"]);
    expect(await errorStatus(updateGardenBed(member, found.id, { name: "Nope" }))).toBe(403);
  });

  it("follows a garden override, and stops working when it is removed", async () => {
    const { managerId, organization, garden } = await organizationGardenSetup();
    const bed = await addBed(managerId, garden.id, { name: "Bed A" });
    const studentId = await fixtures.user("Priya", "Nair");
    const membership = await fixtures.member(organization.id, studentId, "Student");
    await setGardenPermission(db, organization.id, {
      organizationMembershipId: membership.id,
      gardenId: garden.id,
      resourceRoleId: await roleId("Contributor"),
    });

    const found = await getGardenBedByQrIdentifier(studentId, bed.qrIdentifier);
    await removeGardenPermission(db, organization.id, membership.id, garden.id);

    expect(found.id).toBe(bed.id);
    expect(await errorStatus(getGardenBedByQrIdentifier(studentId, bed.qrIdentifier))).toBe(404);
  });

  it("never opens a bed in someone else's personal garden", async () => {
    const { ownerId, garden } = await personalGardenSetup();
    const { managerId } = await organizationGardenSetup();
    const bed = await addBed(ownerId, garden.id, { name: "Bed A" });

    expect(await errorStatus(getGardenBedByQrIdentifier(managerId, bed.qrIdentifier))).toBe(404);
  });

  it("doesn't treat a bed's id as its code", async () => {
    const { ownerId, garden } = await personalGardenSetup();
    const bed = await addBed(ownerId, garden.id, { name: "Bed A" });

    expect(await errorStatus(getGardenBedByQrIdentifier(ownerId, bed.id))).toBe(404);
  });

  it("answers the same for a bed the caller can't see as for a code that doesn't exist", async () => {
    const { managerId, student, outsider, garden } = await organizationGardenSetup();
    const bed = await addBed(managerId, garden.id, { name: "Greenhouse bed" });

    const statuses = await Promise.all([
      errorStatus(getGardenBedByQrIdentifier(student, bed.qrIdentifier)),
      errorStatus(getGardenBedByQrIdentifier(outsider, bed.qrIdentifier)),
      errorStatus(getGardenBedByQrIdentifier(outsider, MISSING_ID)),
    ]);

    expect(statuses).toEqual([404, 404, 404]);
    expect(await errorMessage(getGardenBedByQrIdentifier(outsider, bed.qrIdentifier))).toBe(
      await errorMessage(getGardenBedByQrIdentifier(outsider, MISSING_ID)),
    );
  });
});

describe("getGardenBed", () => {
  it("shows a bed to the owner of a personal garden, with what they may do", async () => {
    const { ownerId, garden } = await personalGardenSetup();
    const bed = await addBed(ownerId, garden.id, { name: "Bed A" });

    const found = await getGardenBed(ownerId, bed.id);

    expect(found).toMatchObject({ id: bed.id, name: "Bed A", gardenId: garden.id });
    expect(found.capabilities).toEqual(expect.arrayContaining(["view", "edit_bed", "create_bed"]));
  });

  it("shows an organization member a bed with only the capabilities their role gives", async () => {
    const { managerId, member, garden } = await organizationGardenSetup();
    const bed = await addBed(managerId, garden.id, { name: "Bed A" });

    const found = await getGardenBed(member, bed.id);

    expect(found.capabilities).toEqual(["view"]);
  });

  it("gives the same answer for a bed someone can't see as for one that doesn't exist", async () => {
    const { managerId, student, outsider, garden } = await organizationGardenSetup();
    const bed = await addBed(managerId, garden.id, { name: "Bed A" });

    const asStudent = await errorMessage(getGardenBed(student, bed.id));
    const asOutsider = await errorMessage(getGardenBed(outsider, bed.id));
    const missing = await errorMessage(getGardenBed(outsider, MISSING_ID));

    expect(asStudent).toBe("Garden bed not found.");
    expect(asOutsider).toBe(asStudent);
    expect(missing).toBe(asStudent);
    expect(await errorStatus(getGardenBed(outsider, bed.id))).toBe(404);
  });

  it("never shows a bed in someone else's personal garden", async () => {
    const { ownerId, garden } = await personalGardenSetup();
    const { managerId } = await organizationGardenSetup();
    const bed = await addBed(ownerId, garden.id, { name: "Bed A" });

    expect(await errorStatus(getGardenBed(managerId, bed.id))).toBe(404);
  });
});

describe("listGardenBeds", () => {
  it("lists a garden's beds, oldest first, in pages", async () => {
    const { ownerId, garden } = await personalGardenSetup();
    const first = await addBed(ownerId, garden.id, { name: "Bed A" });
    const second = await addBed(ownerId, garden.id, { name: "Bed B" });
    const third = await addBed(ownerId, garden.id, { name: "Bed C" });

    const page1 = await listGardenBeds(ownerId, garden.id, { limit: 2 });
    const page2 = await listGardenBeds(ownerId, garden.id, {
      limit: 2,
      after: page1.next ?? undefined,
    });

    expect(page1.items.map((b) => b.id)).toEqual([first.id, second.id]);
    expect(page1.next).not.toBeNull();
    expect(page2.items.map((b) => b.id)).toEqual([third.id]);
    expect(page2.next).toBeNull();
  });

  it("only lists the beds of the garden asked about", async () => {
    const { ownerId, garden } = await personalGardenSetup();
    const other = await createGarden(ownerId, { name: "Front yard" });
    fixtures.trackGarden(other.id);
    const mine = await addBed(ownerId, garden.id, { name: "Bed A" });
    await addBed(ownerId, other.id, { name: "Elsewhere" });

    const listed = await listGardenBeds(ownerId, garden.id, { limit: 10 });

    expect(listed.items.map((b) => b.id)).toEqual([mine.id]);
  });

  it("lets anyone who can view the garden see its beds, and hides it from everyone else", async () => {
    const { managerId, member, student, outsider, garden } = await organizationGardenSetup();
    await addBed(managerId, garden.id, { name: "Bed A" });

    const asMember = await listGardenBeds(member, garden.id, { limit: 10 });
    const statuses = await Promise.all(
      [student, outsider].map((id) => errorStatus(listGardenBeds(id, garden.id, { limit: 10 }))),
    );

    expect(asMember.items).toHaveLength(1);
    expect(statuses).toEqual([404, 404]);
  });
});

describe("updateGardenBed", () => {
  it("renames a bed without changing its QR identifier", async () => {
    const { ownerId, garden } = await personalGardenSetup();
    const bed = await addBed(ownerId, garden.id, { name: "Bed A" });

    const updated = await updateGardenBed(ownerId, bed.id, { name: "Raised bed" });

    expect(updated.name).toBe("Raised bed");
    expect(updated.qrIdentifier).toBe(bed.qrIdentifier);
    expect((await getGardenBed(ownerId, bed.id)).name).toBe("Raised bed");
  });

  it("changes only what it is given, and clears the description when told to", async () => {
    const { ownerId, garden } = await personalGardenSetup();
    const bed = await addBed(ownerId, garden.id, { name: "Bed A", description: "Sunny" });

    const renamed = await updateGardenBed(ownerId, bed.id, { name: "Bed B" });
    const cleared = await updateGardenBed(ownerId, bed.id, { description: null });

    expect([renamed.name, renamed.description]).toEqual(["Bed B", "Sunny"]);
    expect([cleared.name, cleared.description]).toEqual(["Bed B", null]);
  });

  it("lets a manager edit an organization garden's bed, and refuses people who can only view", async () => {
    const { managerId, member, garden } = await organizationGardenSetup();
    const bed = await addBed(managerId, garden.id, { name: "Bed A" });

    const byManager = await updateGardenBed(managerId, bed.id, { name: "Renamed" });
    const byMember = await errorStatus(updateGardenBed(member, bed.id, { name: "Hijacked" }));

    expect(byManager.name).toBe("Renamed");
    expect(byMember).toBe(403);
    expect((await getGardenBed(managerId, bed.id)).name).toBe("Renamed");
  });

  it("says 404 for a bed the caller can't see, or that doesn't exist", async () => {
    const { managerId, outsider, garden } = await organizationGardenSetup();
    const bed = await addBed(managerId, garden.id, { name: "Bed A" });

    const statuses = await Promise.all([
      errorStatus(updateGardenBed(outsider, bed.id, { name: "Nope" })),
      errorStatus(updateGardenBed(outsider, MISSING_ID, { name: "Nope" })),
    ]);

    expect(statuses).toEqual([404, 404]);
  });
});

describe("deleteGardenBed", () => {
  it("deletes the bed and nothing else", async () => {
    const { ownerId, garden } = await personalGardenSetup();
    const doomed = await addBed(ownerId, garden.id, { name: "Bed A" });
    const kept = await addBed(ownerId, garden.id, { name: "Bed B" });

    await deleteGardenBed(ownerId, doomed.id);

    expect(await errorStatus(getGardenBed(ownerId, doomed.id))).toBe(404);
    expect((await getGardenBed(ownerId, kept.id)).name).toBe("Bed B");
    expect((await listGardenBeds(ownerId, garden.id, { limit: 10 })).items).toHaveLength(1);
  });

  it("says 404 when the bed is already gone", async () => {
    const { ownerId, garden } = await personalGardenSetup();
    const bed = await addBed(ownerId, garden.id, { name: "Bed A" });
    await deleteGardenBed(ownerId, bed.id);

    expect(await errorStatus(deleteGardenBed(ownerId, bed.id))).toBe(404);
  });

  it("lets a manager delete an organization garden's bed, and refuses people who can only view", async () => {
    const { managerId, member, garden } = await organizationGardenSetup();
    const bed = await addBed(managerId, garden.id, { name: "Bed A" });

    const byMember = await errorStatus(deleteGardenBed(member, bed.id));
    expect((await getGardenBed(managerId, bed.id)).id).toBe(bed.id);
    await deleteGardenBed(managerId, bed.id);

    expect(byMember).toBe(403);
    expect(await errorStatus(getGardenBed(managerId, bed.id))).toBe(404);
  });

  it("says 404 to people who can't see the bed, and leaves it alone", async () => {
    const { managerId, outsider, garden } = await organizationGardenSetup();
    const bed = await addBed(managerId, garden.id, { name: "Bed A" });

    expect(await errorStatus(deleteGardenBed(outsider, bed.id))).toBe(404);
    expect((await getGardenBed(managerId, bed.id)).id).toBe(bed.id);
  });
});

// A 3 by 4 grid: rows 1 to 3, columns 1 to 4.
async function smallGardenSetup() {
  const ownerId = await fixtures.user("Maya", "Lopez");
  const garden = await createGarden(ownerId, { name: "Back yard", gridRows: 3, gridColumns: 4 });
  fixtures.trackGarden(garden.id);
  return { ownerId, garden };
}

describe("placing a bed on the garden's grid", () => {
  it("puts a new bed in the cell it is given", async () => {
    const { ownerId, garden } = await smallGardenSetup();

    const placed = await addBed(ownerId, garden.id, {
      name: "Bed A",
      gridRow: 2,
      gridColumn: 4,
    });

    expect(placed).toMatchObject({ gridRow: 2, gridColumn: 4 });
    expect(await getGardenBed(ownerId, placed.id)).toMatchObject({ gridRow: 2, gridColumn: 4 });
  });

  it("accepts the corners of the grid and refuses cells outside it", async () => {
    const { ownerId, garden } = await smallGardenSetup();

    await addBed(ownerId, garden.id, { name: "First", gridRow: 1, gridColumn: 1 });
    await addBed(ownerId, garden.id, { name: "Last", gridRow: 3, gridColumn: 4 });
    const tooLow = await errorStatus(
      addBed(ownerId, garden.id, { name: "X", gridRow: 4, gridColumn: 1 }),
    );
    const tooWide = await errorMessage(
      addBed(ownerId, garden.id, { name: "X", gridRow: 1, gridColumn: 5 }),
    );

    expect(tooLow).toBe(400);
    expect(tooWide).toBe("That spot is outside the garden's 3 by 4 grid.");
  });

  it("refuses a cell that already has a bed", async () => {
    const { ownerId, garden } = await smallGardenSetup();
    await addBed(ownerId, garden.id, { name: "Bed A", gridRow: 2, gridColumn: 2 });

    const attempt = () => addBed(ownerId, garden.id, { name: "Bed B", gridRow: 2, gridColumn: 2 });

    expect(await errorStatus(attempt())).toBe(409);
    expect(await errorMessage(attempt())).toBe("That spot already has a bed.");
    expect((await listGardenBeds(ownerId, garden.id, { limit: 10 })).items).toHaveLength(1);
  });

  it("gives the cell to one of two people who ask for it at the same moment, and tells the other", async () => {
    const { ownerId, garden } = await smallGardenSetup();
    const place = (name: string) => addBed(ownerId, garden.id, { name, gridRow: 1, gridColumn: 1 });

    const results = await Promise.allSettled([place("Bed A"), place("Bed B")]);

    const rejected = results.filter((result) => result.status === "rejected");
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({ status: 409 });
  });

  it("never leaves a bed outside the grid when a resize and a placement happen at the same moment", async () => {
    const { ownerId } = await smallGardenSetup();

    // Each round is a fresh 3 by 4 garden: shrink it to one row while a bed is put in row 3.
    for (let round = 0; round < 5; round++) {
      const garden = await createGarden(ownerId, { name: "Round", gridRows: 3, gridColumns: 4 });
      fixtures.trackGarden(garden.id);

      const [shrink, place] = await Promise.allSettled([
        updateGarden(ownerId, garden.id, { gridRows: 1 }),
        addBed(ownerId, garden.id, { name: "Late", gridRow: 3, gridColumn: 1 }),
      ]);

      // One wins and the other is told no, whichever got there first.
      expect([shrink.status, place.status].sort()).toEqual(["fulfilled", "rejected"]);
      const after = await getGarden(ownerId, garden.id);
      const beds = (await listGardenBeds(ownerId, garden.id, { limit: 10 })).items;
      for (const bed of beds) expect(bed.gridRow).toBeLessThanOrEqual(after.gridRows);
    }
  });

  it("moves a bed to a free cell, and keeps it in place when asked for its own cell", async () => {
    const { ownerId, garden } = await smallGardenSetup();
    const bed = await addBed(ownerId, garden.id, {
      name: "Bed A",
      gridRow: 1,
      gridColumn: 1,
    });

    const moved = await updateGardenBed(ownerId, bed.id, { gridRow: 3, gridColumn: 2 });
    const same = await updateGardenBed(ownerId, bed.id, { gridRow: 3, gridColumn: 2 });

    expect(moved).toMatchObject({ gridRow: 3, gridColumn: 2 });
    expect(same).toMatchObject({ gridRow: 3, gridColumn: 2 });
  });

  it("leaves the position alone when only the name changes", async () => {
    const { ownerId, garden } = await smallGardenSetup();
    const bed = await addBed(ownerId, garden.id, {
      name: "Bed A",
      gridRow: 2,
      gridColumn: 3,
    });

    const renamed = await updateGardenBed(ownerId, bed.id, { name: "Bed Z" });

    expect(renamed).toMatchObject({ name: "Bed Z", gridRow: 2, gridColumn: 3 });
  });

  it("refuses to move a bed outside the grid or onto another bed", async () => {
    const { ownerId, garden } = await smallGardenSetup();
    const bed = await addBed(ownerId, garden.id, { name: "A", gridRow: 1, gridColumn: 1 });
    await addBed(ownerId, garden.id, { name: "B", gridRow: 2, gridColumn: 2 });

    const outside = await errorStatus(
      updateGardenBed(ownerId, bed.id, { gridRow: 9, gridColumn: 1 }),
    );
    const taken = await errorStatus(
      updateGardenBed(ownerId, bed.id, { gridRow: 2, gridColumn: 2 }),
    );

    expect([outside, taken]).toEqual([400, 409]);
    expect(await getGardenBed(ownerId, bed.id)).toMatchObject({ gridRow: 1, gridColumn: 1 });
  });

  it("places beds only for people who may create or edit beds", async () => {
    const { managerId, garden, member } = await organizationGardenSetup();
    const bed = await addBed(managerId, garden.id, { name: "Bed A" });

    const create = await errorStatus(
      addBed(member, garden.id, { name: "B", gridRow: 1, gridColumn: 1 }),
    );
    const move = await errorStatus(updateGardenBed(member, bed.id, { gridRow: 1, gridColumn: 1 }));

    expect([create, move]).toEqual([403, 403]);
  });
});
