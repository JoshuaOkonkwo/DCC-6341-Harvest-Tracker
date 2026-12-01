import { describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import {
  findBuiltInRole,
  getRoleCapabilityKeys,
  listBuiltInMembershipRoles,
} from "../../src/repositories/resourceRoleRepository.js";

// Expected capability sets are copied from the built-in roles table in docs/data-model.md.
const gardenCapabilities = [
  "view",
  "edit_garden",
  "create_bed",
  "edit_bed",
  "create_planting",
  "edit_planting",
  "add_observation",
  "add_milestone",
  "add_harvest",
  "upload_photo",
];

async function capabilitiesOf(roleName: string) {
  const role = await findBuiltInRole(db, roleName);
  if (!role) throw new Error(`Built-in role ${roleName} is missing`);
  return (await getRoleCapabilityKeys(db, role.id)).sort();
}

const organizationCapabilities = [
  "create_garden",
  "manage_members",
  "manage_organization",
  "manage_roles",
  "manage_permissions",
];

describe("built-in roles", () => {
  it("give a Manager every garden capability, the organization management capabilities, classes, and the discussion board", async () => {
    expect(await capabilitiesOf("Manager")).toEqual(
      [
        ...gardenCapabilities,
        ...organizationCapabilities,
        "manage_classrooms",
        "teach_classes",
        "post_discussion",
        "moderate_discussion",
      ].sort(),
    );
  });

  it.each([
    ["Viewer", ["view"]],
    [
      "Contributor",
      [
        "view",
        "create_bed",
        "edit_bed",
        "create_planting",
        "edit_planting",
        "add_observation",
        "add_milestone",
        "add_harvest",
        "upload_photo",
        "teach_classes",
        "post_discussion",
      ],
    ],
  ])("give %s exactly the documented capabilities", async (roleName, expected) => {
    expect(await capabilitiesOf(roleName)).toEqual([...expected].sort());
  });

  it("are all roles a member can hold, ranked so managers sit above Contributors and Viewers", async () => {
    const roles = await listBuiltInMembershipRoles(db);
    const ranks = Object.fromEntries(roles.map((role) => [role.name, role.rank]));

    expect(ranks).toEqual({ Manager: 3, Contributor: 2, Viewer: 1 });
  });

  it("no longer include Educator or Student, which are places in a class", async () => {
    expect(await findBuiltInRole(db, "Educator")).toBeUndefined();
    expect(await findBuiltInRole(db, "Student")).toBeUndefined();
  });
});
