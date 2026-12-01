import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { organization } from "../../src/db/schema/index.js";
import { getOrganization, listOrganizations } from "../../src/services/organizationService.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();

afterEach(async () => {
  await fixtures.cleanup();
});

// The creator owns the organization, so they hold every capability the application has.
const OWNER_CAPABILITIES = [
  "add_harvest",
  "add_milestone",
  "add_observation",
  "create_activity",
  "create_bed",
  "create_garden",
  "create_planting",
  "edit_bed",
  "edit_garden",
  "edit_planting",
  "manage_classroom_files",
  "manage_classrooms",
  "manage_members",
  "manage_organization",
  "manage_permissions",
  "manage_roles",
  "moderate_discussion",
  "post_discussion",
  "review_submissions",
  "submit_activity",
  "teach_classes",
  "upload_photo",
  "view",
];

// Capabilities kept for later classroom stories, which no role holds yet. Only the owner, who holds
// every capability, has them.
const UNASSIGNED_CAPABILITIES = [
  "create_activity",
  "manage_classroom_files",
  "review_submissions",
  "submit_activity",
];

// Organizations created in one test can share a timestamp, so give them distinct ones to make the
// newest-first order certain.
async function setCreatedAt(organizationId: string, createdAt: Date) {
  await db.update(organization).set({ createdAt }).where(eq(organization.id, organizationId));
}

describe("listOrganizations", () => {
  it("lists only the organizations the caller is an active member of", async () => {
    const callerId = await fixtures.user();
    const otherId = await fixtures.user();

    const own = await fixtures.organizationWithManager(callerId);
    const joined = await fixtures.organizationWithManager(otherId);
    await fixtures.member(joined.organization.id, callerId, "Viewer");
    const invitedTo = await fixtures.organizationWithManager(otherId);
    await fixtures.member(invitedTo.organization.id, callerId, "Viewer", "invited");
    const removedFrom = await fixtures.organizationWithManager(otherId);
    await fixtures.member(removedFrom.organization.id, callerId, "Viewer", "removed");
    await fixtures.organizationWithManager(otherId); // a stranger's organization

    const page = await listOrganizations(callerId, { limit: 20 });

    expect(page.items.map((item) => item.id).sort()).toEqual(
      [own.organization.id, joined.organization.id].sort(),
    );
    expect(page.next).toBeNull();
  });

  it("returns an empty page for someone with no organizations", async () => {
    const callerId = await fixtures.user();

    expect(await listOrganizations(callerId, { limit: 20 })).toEqual({ items: [], next: null });
  });

  it("gives each organization the caller's role, its capabilities, and the member count", async () => {
    const callerId = await fixtures.user();
    const otherId = await fixtures.user();
    const managed = await fixtures.organizationWithManager(callerId, { memberLimit: 10 });
    await fixtures.member(managed.organization.id, await fixtures.user(), "Viewer");
    await fixtures.member(managed.organization.id, await fixtures.user(), "Viewer", "invited");
    await fixtures.member(managed.organization.id, await fixtures.user(), "Viewer", "removed");
    const joined = await fixtures.organizationWithManager(otherId);
    await fixtures.member(joined.organization.id, callerId, "Viewer");

    const { items } = await listOrganizations(callerId, { limit: 20 });
    const byId = new Map(items.map((item) => [item.id, item]));

    expect(byId.get(managed.organization.id)).toMatchObject({
      name: managed.organization.name,
      organizationType: "standard",
      memberLimit: 10,
      isPublic: false,
      description: null,
      createdByUserId: callerId,
      // The manager, the active member, and the invited one. Removed members don't count.
      memberCount: 3,
      role: { name: "Manager" },
      capabilities: OWNER_CAPABILITIES,
      isOwner: true,
    });
    expect(byId.get(joined.organization.id)).toMatchObject({
      memberCount: 2,
      role: { name: "Viewer" },
      capabilities: ["view"],
    });
    expect(byId.get(joined.organization.id)).not.toHaveProperty("roleId");
  });

  it("lists the newest organization first, in pages", async () => {
    const callerId = await fixtures.user();
    const ids: string[] = [];
    for (let day = 1; day <= 3; day++) {
      const { organization: created } = await fixtures.organizationWithManager(callerId);
      await setCreatedAt(created.id, new Date(`2026-10-0${day}T12:00:00Z`));
      ids.push(created.id);
    }

    const first = await listOrganizations(callerId, { limit: 2 });
    expect(first.items.map((item) => item.id)).toEqual([ids[2], ids[1]]);
    expect(first.next).not.toBeNull();

    const second = await listOrganizations(callerId, { limit: 2, after: first.next! });
    expect(second.items.map((item) => item.id)).toEqual([ids[0]]);
    expect(second.next).toBeNull();
  });
});

describe("getOrganization", () => {
  it("returns the organization with the caller's role, capabilities, and member count", async () => {
    const managerId = await fixtures.user();
    const { organization: created } = await fixtures.organizationWithManager(managerId, {
      organizationType: "educational",
    });
    const secondManagerId = await fixtures.user();
    await fixtures.member(created.id, secondManagerId, "Manager");

    const seen = await getOrganization(secondManagerId, created.id);

    expect(seen).toMatchObject({
      id: created.id,
      name: created.name,
      organizationType: "educational",
      memberLimit: null,
      memberCount: 2,
      role: { name: "Manager" },
    });
    // A Manager who isn't the owner holds everything but the capabilities no role has yet.
    expect(seen.isOwner).toBe(false);
    expect(seen.capabilities).toEqual(
      OWNER_CAPABILITIES.filter((key) => !UNASSIGNED_CAPABILITIES.includes(key)),
    );
  });

  it("says 404 to strangers, invited and removed members, and for organizations that don't exist", async () => {
    const managerId = await fixtures.user();
    const { organization: created } = await fixtures.organizationWithManager(managerId);
    const strangerId = await fixtures.user();
    const invitedId = await fixtures.user();
    await fixtures.member(created.id, invitedId, "Viewer", "invited");
    const removedId = await fixtures.user();
    await fixtures.member(created.id, removedId, "Viewer", "removed");

    for (const userId of [strangerId, invitedId, removedId]) {
      await expect(getOrganization(userId, created.id)).rejects.toMatchObject({
        status: 404,
        message: "Organization not found.",
      });
    }
    await expect(getOrganization(managerId, randomUUID())).rejects.toMatchObject({
      status: 404,
      message: "Organization not found.",
    });
  });
});
