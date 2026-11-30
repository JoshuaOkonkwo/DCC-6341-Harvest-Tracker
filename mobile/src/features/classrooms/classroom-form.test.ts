import {
  classroomChangesFrom,
  classTitle,
  studentsLabel,
  validateClassroom,
} from "./classroom-form";
import { colorOf, COLOR_KEYS } from "@/constants/card-colors";

const fields = (overrides = {}) => ({
  name: "Biology",
  sectionLabel: "",
  description: "",
  color: "green" as const,
  ...overrides,
});

describe("validateClassroom", () => {
  it("trims the fields and leaves out an empty section and description", () => {
    expect(
      validateClassroom(fields({ name: "  Biology ", sectionLabel: " ", color: "plum" })),
    ).toEqual({ values: { name: "Biology", color: "plum" } });
    expect(
      validateClassroom(fields({ sectionLabel: " Period 2 ", description: " Soil " })),
    ).toEqual({
      values: { name: "Biology", color: "green", sectionLabel: "Period 2", description: "Soil" },
    });
  });

  it("asks for a name, and keeps every field within the API's limits", () => {
    expect(validateClassroom(fields({ name: "  " }))).toEqual({
      errors: { name: "Enter a name for the class." },
    });
    expect(
      validateClassroom(
        fields({
          name: "x".repeat(101),
          sectionLabel: "x".repeat(51),
          description: "x".repeat(501),
        }),
      ),
    ).toEqual({
      errors: {
        name: "Use 100 characters or fewer for the name.",
        sectionLabel: "Use 50 characters or fewer for the section.",
        description: "Use 500 characters or fewer for the description.",
      },
    });
  });
});

describe("classroomChangesFrom", () => {
  const current = { name: "Biology", sectionLabel: "Period 2", description: null, color: "green" };

  it("sends only what changed, and null to clear the section", () => {
    expect(classroomChangesFrom(current, { name: "Biology", color: "teal" })).toEqual({
      sectionLabel: null,
      color: "teal",
    });
  });

  it("sends nothing when nothing changed", () => {
    expect(
      classroomChangesFrom(current, { name: "Biology", sectionLabel: "Period 2", color: "green" }),
    ).toEqual({});
  });
});

describe("labels", () => {
  it("puts the section after the name", () => {
    expect(classTitle({ name: "Biology", sectionLabel: "Period 2" })).toBe("Biology (Period 2)");
    expect(classTitle({ name: "Biology", sectionLabel: null })).toBe("Biology");
  });

  it("counts students", () => {
    expect([studentsLabel(0), studentsLabel(1), studentsLabel(24)]).toEqual([
      "0 students",
      "1 student",
      "24 students",
    ]);
  });
});

describe("colours", () => {
  it("offers the same eight colours as the API, and falls back to green", () => {
    expect(COLOR_KEYS).toEqual([
      "green",
      "teal",
      "blue",
      "indigo",
      "plum",
      "rose",
      "amber",
      "slate",
    ]);
    expect(colorOf("neon")).toBe(colorOf("green"));
  });
});
