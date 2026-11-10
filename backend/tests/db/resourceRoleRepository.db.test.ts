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
  it("give a Manager every garden capability and the organization management capabilities", async () => {
    expect(await capabilitiesOf("Manager")).toEqual(
      [...gardenCapabilities, ...organizationCapabilities].sort(),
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
      ],
    ],
    [
      "Educator",
      [
        ...gardenCapabilities,
        ...organizationCapabilities,
        "manage_classrooms",
        "create_activity",
        "manage_classroom_files",
        "review_submissions",
      ],
    ],
    ["Student", ["submit_activity"]],
  ])("give %s exactly the documented capabilities", async (roleName, expected) => {
    expect(await capabilitiesOf(roleName)).toEqual([...expected].sort());
  });

  it("are all roles a member can hold, ranked so managers sit above Contributors and Viewers", async () => {
    const roles = await listBuiltInMembershipRoles(db);
    const ranks = Object.fromEntries(roles.map((role) => [role.name, role.rank]));

    expect(ranks).toEqual({
      Manager: 3,
      Educator: 3,
      Contributor: 2,
      Student: 2,
      Viewer: 1,
    });
  });
});
