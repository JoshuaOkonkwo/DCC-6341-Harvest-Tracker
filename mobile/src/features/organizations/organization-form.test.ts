import {
  changesFrom,
  EMPTY_ORGANIZATION_FIELDS,
  fieldsFrom,
  membersLabel,
  shownColor,
  validateOrganization,
  type OrganizationFields,
} from "./organization-form";
import type { Organization } from "./types";

function fields(overrides: Partial<OrganizationFields> = {}): OrganizationFields {
  return { ...EMPTY_ORGANIZATION_FIELDS, name: "Garden Club", ...overrides };
}

function organization(overrides: Partial<Organization> = {}): Organization {
  return {
    id: "o-1",
    name: "Garden Club",
    description: "Saturdays",
    organizationType: "standard",
    isPublic: false,
    memberLimit: 25,
    color: null,
    ownerUserId: "u-1",
    createdByUserId: "u-1",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("validateOrganization", () => {
  it("trims the text, and leaves out an empty description and an empty limit", () => {
    expect(validateOrganization(fields({ name: "  Garden Club ", description: "  " }))).toEqual({
      values: {
        name: "Garden Club",
        description: undefined,
        organizationType: "standard",
        memberLimit: undefined,
        isPublic: false,
      },
    });
  });

  it("hands on the type, the visibility, and the limit as a number", () => {
    const checked = validateOrganization(
      fields({ organizationType: "educational", isPublic: true, memberLimit: " 30 " }),
    );

    expect(checked).toMatchObject({
      values: { organizationType: "educational", isPublic: true, memberLimit: 30 },
    });
  });

  it("asks for a name", () => {
    expect(validateOrganization(fields({ name: "   " }))).toEqual({
      errors: { name: "Enter a name for the organization." },
    });
  });

  it("refuses a name or description that is too long", () => {
    const checked = validateOrganization(
      fields({ name: "a".repeat(76), description: "b".repeat(501) }),
    );

    expect(checked).toEqual({
      errors: {
        name: "Use 75 characters or fewer for the name.",
        description: "Use 500 characters or fewer for the description.",
      },
    });
  });

  it("doesn't hold an unchanged name to the limit, so other settings can still be saved", () => {
    const longName = "a".repeat(90);

    expect(
      validateOrganization(fields({ name: longName }), { currentName: longName }),
    ).toHaveProperty("values");
    expect(
      validateOrganization(fields({ name: `${longName}b` }), { currentName: longName }),
    ).toEqual({ errors: { name: "Use 75 characters or fewer for the name." } });
  });

  it("accepts exactly 75 and 500 characters", () => {
    expect(
      validateOrganization(fields({ name: "a".repeat(75), description: "b".repeat(500) })),
    ).toHaveProperty("values");
  });

  it.each(["0", "-3", "2.5", "ten", "1e3"])("refuses %p as a member limit", (memberLimit) => {
    expect(validateOrganization(fields({ memberLimit }))).toEqual({
      errors: {
        memberLimit: "Enter a whole number of 1 or more, or leave it empty for no limit.",
      },
    });
  });

  it("refuses a limit larger than the server can store", () => {
    expect(validateOrganization(fields({ memberLimit: "2147483648" }))).toEqual({
      errors: { memberLimit: "That limit is too large. Leave it empty for no limit." },
    });
    expect(validateOrganization(fields({ memberLimit: "2147483647" }))).toHaveProperty("values");
  });

  it("refuses a limit below the seats already taken, when it knows them", () => {
    expect(validateOrganization(fields({ memberLimit: "2" }), { memberCount: 3 })).toEqual({
      errors: { memberLimit: "The limit can't be lower than the 3 current and invited members." },
    });
    expect(validateOrganization(fields({ memberLimit: "3" }), { memberCount: 3 })).toHaveProperty(
      "values",
    );
  });
});

describe("fieldsFrom", () => {
  it("fills the form with an organization's settings", () => {
    expect(fieldsFrom(organization())).toEqual({
      name: "Garden Club",
      description: "Saturdays",
      organizationType: "standard",
      memberLimit: "25",
      isPublic: false,
      // Never picked, so the one worked out from the id.
      color: shownColor(organization()),
    });
  });

  it("fills in the colour a manager picked", () => {
    expect(fieldsFrom(organization({ color: "plum" })).color).toBe("plum");
  });

  it("leaves the description and limit empty when there are none", () => {
    expect(fieldsFrom(organization({ description: null, memberLimit: null }))).toMatchObject({
      description: "",
      memberLimit: "",
    });
  });
});

describe("changesFrom", () => {
  const unchanged = {
    name: "Garden Club",
    description: "Saturdays",
    organizationType: "standard" as const,
    memberLimit: 25,
    isPublic: false,
  };

  it("is empty when nothing changed", () => {
    expect(changesFrom(organization(), unchanged)).toEqual({});
  });

  it("sends only what changed", () => {
    expect(
      changesFrom(organization(), {
        ...unchanged,
        name: "Garden Society",
        organizationType: "educational",
        isPublic: true,
      }),
    ).toEqual({ name: "Garden Society", organizationType: "educational", isPublic: true });
  });

  it("clears an emptied description and removes an emptied limit", () => {
    expect(
      changesFrom(organization(), { ...unchanged, description: undefined, memberLimit: undefined }),
    ).toEqual({ description: null, memberLimit: null });
  });

  it("keeps an automatic colour automatic unless another is picked", () => {
    const automatic = shownColor(organization());
    const other = automatic === "plum" ? "teal" : "plum";

    expect(changesFrom(organization(), { ...unchanged, color: automatic })).toEqual({});
    expect(changesFrom(organization(), { ...unchanged, color: other })).toEqual({ color: other });
  });

  it("sets a limit and a description where there were none", () => {
    expect(changesFrom(organization({ description: null, memberLimit: null }), unchanged)).toEqual({
      description: "Saturdays",
      memberLimit: 25,
    });
  });
});

describe("membersLabel", () => {
  it("counts members, against the limit when there is one", () => {
    expect(membersLabel({ memberCount: 1, memberLimit: null })).toBe("1 member");
    expect(membersLabel({ memberCount: 4, memberLimit: null })).toBe("4 members");
    expect(membersLabel({ memberCount: 4, memberLimit: 25 })).toBe("4 of 25 members");
  });
});
