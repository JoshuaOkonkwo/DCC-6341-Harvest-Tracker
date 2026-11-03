import { changesFrom, ownerLabel, validateNameAndDescription } from "./garden-form";

describe("validateNameAndDescription", () => {
  it("accepts a name, trimmed, and leaves the description out when it is empty", () => {
    expect(
      validateNameAndDescription({ name: "  Back yard  ", description: "   " }, "garden"),
    ).toEqual({ values: { name: "Back yard", description: undefined } });
  });

  it("keeps a description, trimmed", () => {
    expect(
      validateNameAndDescription({ name: "Bed A", description: "  Sunny, by the fence " }, "bed"),
    ).toEqual({ values: { name: "Bed A", description: "Sunny, by the fence" } });
  });

  it("asks for a name, naming what it is for", () => {
    expect(validateNameAndDescription({ name: "   ", description: "" }, "garden")).toEqual({
      errors: { name: "Enter a name for the garden." },
    });
    expect(validateNameAndDescription({ name: "", description: "" }, "bed")).toEqual({
      errors: { name: "Enter a name for the bed." },
    });
  });

  it("accepts a name of exactly 100 characters, but not 101", () => {
    expect(
      validateNameAndDescription({ name: "x".repeat(100), description: "" }, "bed"),
    ).toHaveProperty("values");
    expect(validateNameAndDescription({ name: "x".repeat(101), description: "" }, "bed")).toEqual({
      errors: { name: "Use 100 characters or fewer for the name." },
    });
  });

  it("accepts a description of exactly 500 characters, but not 501", () => {
    expect(
      validateNameAndDescription({ name: "Bed", description: "x".repeat(500) }, "bed"),
    ).toHaveProperty("values");
    expect(
      validateNameAndDescription({ name: "Bed", description: "x".repeat(501) }, "bed"),
    ).toEqual({
      errors: { description: "Use 500 characters or fewer for the description." },
    });
  });

  it("reports every problem at once", () => {
    expect(
      validateNameAndDescription({ name: "", description: "x".repeat(501) }, "garden"),
    ).toEqual({
      errors: {
        name: "Enter a name for the garden.",
        description: "Use 500 characters or fewer for the description.",
      },
    });
  });

  it("measures length after trimming, as the API does", () => {
    expect(
      validateNameAndDescription({ name: ` ${"x".repeat(100)} `, description: "" }, "bed"),
    ).toHaveProperty("values");
  });
});

describe("changesFrom", () => {
  const bed = { name: "Bed A", description: "Sunny" };

  it("is empty when nothing is different", () => {
    expect(changesFrom(bed, { name: "Bed A", description: "Sunny" })).toEqual({});
  });

  it("holds only the name when only the name changed", () => {
    expect(changesFrom(bed, { name: "Raised bed", description: "Sunny" })).toEqual({
      name: "Raised bed",
    });
  });

  it("holds only the description when only the description changed", () => {
    expect(changesFrom(bed, { name: "Bed A", description: "Shady" })).toEqual({
      description: "Shady",
    });
  });

  it("clears the description with null when it was emptied", () => {
    expect(changesFrom(bed, { name: "Bed A", description: undefined })).toEqual({
      description: null,
    });
  });

  it("treats a missing description and an empty one as the same", () => {
    const noDescription = { name: "Bed A", description: null };

    expect(changesFrom(noDescription, { name: "Bed A", description: undefined })).toEqual({});
  });
});

describe("ownerLabel", () => {
  it("says a garden with an organization is an organization garden, and any other is personal", () => {
    expect(ownerLabel({ organizationId: "org-1" })).toBe("Organization");
    expect(ownerLabel({ organizationId: null })).toBe("Personal");
  });
});
