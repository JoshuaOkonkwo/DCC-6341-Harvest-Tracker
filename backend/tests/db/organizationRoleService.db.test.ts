import { afterEach, describe, expect, it } from "vitest";
import { listOrganizationRoles } from "../../src/services/organizationRoleService.js";
import { errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

async function organization(organizationType: "standard" | "educational") {
  const managerId = await fixtures.user("Maya", "Lopez");
  const { organization: created } = await fixtures.organizationWithManager(managerId, {
    organizationType,
  });
  const memberUserId = await fixtures.user("Sam", "Chen");
  await fixtures.member(created.id, memberUserId, "Viewer");
  return { organization: created, managerId, memberUserId };
}

describe("listOrganizationRoles", () => {
  it("offers a standard organization Manager, Contributor, and Viewer, highest first", async () => {
    const { organization: org, managerId } = await organization("standard");

    const roles = await listOrganizationRoles(managerId, org.id);

    expect(roles.map((r) => [r.name, r.membership, r.accessLevel])).toEqual([
      ["Manager", true, false],
      ["Contributor", true, true],
      ["Viewer", true, true],
    ]);
  });

  it("offers an educational organization Educator, Student, and Viewer, and Contributor for gardens", async () => {
    const { organization: org, managerId } = await organization("educational");

    const roles = await listOrganizationRoles(managerId, org.id);

    expect(roles.map((r) => [r.name, r.membership, r.accessLevel])).toEqual([
      ["Educator", true, false],
      ["Contributor", false, true],
      ["Student", true, false],
      ["Viewer", true, true],
    ]);
  });

  it("gives each role an id and a description a picker can show", async () => {
    const { organization: org, managerId } = await organization("standard");

    const roles = await listOrganizationRoles(managerId, org.id);

    for (const role of roles) {
      expect(role.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(typeof role.description).toBe("string");
    }
  });

  it("refuses members who manage neither members nor permissions, and outsiders", async () => {
    const { organization: org, memberUserId } = await organization("standard");
    const other = await organization("standard");

    const asMember = await errorStatus(listOrganizationRoles(memberUserId, org.id));
    const asOutsider = await errorStatus(listOrganizationRoles(other.managerId, org.id));
    const unknown = await errorStatus(
      listOrganizationRoles(other.managerId, "00000000-0000-4000-8000-000000000000"),
    );

    expect([asMember, asOutsider, unknown]).toEqual([403, 404, 404]);
  });
});
