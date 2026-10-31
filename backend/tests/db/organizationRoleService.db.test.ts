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
  await fixtures.member(created.id, memberUserId, "Member");
  return { organization: created, managerId, memberUserId };
}

function summary(roles: { name: string; kind: string }[]) {
  return roles.map((role) => `${role.kind}:${role.name}`).sort();
}

describe("listOrganizationRoles", () => {
  it("offers a standard organization Manager and Member, plus the access levels", async () => {
    const { organization: org, managerId } = await organization("standard");

    const roles = await listOrganizationRoles(managerId, org.id);

    expect(summary(roles)).toEqual([
      "access:Contributor",
      "access:Viewer",
      "membership:Manager",
      "membership:Member",
    ]);
  });

  it("also offers an educational organization Educator and Student", async () => {
    const { organization: org, managerId } = await organization("educational");

    const roles = await listOrganizationRoles(managerId, org.id);

    expect(summary(roles)).toEqual([
      "access:Contributor",
      "access:Viewer",
      "membership:Educator",
      "membership:Manager",
      "membership:Member",
      "membership:Student",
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
