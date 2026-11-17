import { describe, expect, it } from "vitest";
import {
  GROWTH_STAGES,
  isManualStage,
  stageApplies,
  stageName,
  stagesFor,
  stagesLeadingUpTo,
} from "../../src/lib/growthStages.js";

describe("stagesFor", () => {
  it("gives a fruiting crop from seed every stage, in order", () => {
    expect(stagesFor({ cropCategory: "fruiting", plantingMethod: "seed" })).toEqual(GROWTH_STAGES);
    expect(GROWTH_STAGES).toEqual([
      "planted",
      "sprouted",
      "true_leaves",
      "growing",
      "flowering",
      "fruiting",
      "first_harvest",
      "continued_harvest",
      "crop_completed",
    ]);
  });

  it("leaves flowering and fruiting out for leafy greens", () => {
    expect(stagesFor({ cropCategory: "leafy_green", plantingMethod: "seed" })).toEqual([
      "planted",
      "sprouted",
      "true_leaves",
      "growing",
      "first_harvest",
      "continued_harvest",
      "crop_completed",
    ]);
  });

  it("leaves flowering, fruiting, and continued harvest out for root crops", () => {
    expect(stagesFor({ cropCategory: "root", plantingMethod: "seed" })).toEqual([
      "planted",
      "sprouted",
      "true_leaves",
      "growing",
      "first_harvest",
      "crop_completed",
    ]);
  });

  it("leaves sprouted out for a transplant", () => {
    const stages = stagesFor({ cropCategory: "fruiting", plantingMethod: "transplant" });

    expect(stages).not.toContain("sprouted");
    expect(stages).toHaveLength(GROWTH_STAGES.length - 1);
    expect(stageApplies("sprouted", { cropCategory: "root", plantingMethod: "transplant" })).toBe(
      false,
    );
  });
});

describe("isManualStage", () => {
  it("is true only for the stages people mark when they see them", () => {
    expect(GROWTH_STAGES.filter(isManualStage)).toEqual([
      "sprouted",
      "true_leaves",
      "growing",
      "flowering",
      "fruiting",
    ]);
  });
});

describe("stageName", () => {
  it.each([
    ["planted", "Planted"],
    ["true_leaves", "True leaves"],
    ["crop_completed", "Crop completed"],
  ] as const)("names %s %s", (stage, name) => {
    expect(stageName(stage)).toBe(name);
  });
});

describe("stagesLeadingUpTo", () => {
  const tomato = { cropCategory: "fruiting", plantingMethod: "seed" } as const;

  it("gives the stages marked by hand between the last one reached and this one", () => {
    expect(stagesLeadingUpTo(tomato, "flowering", ["planted", "sprouted"])).toEqual([
      "true_leaves",
      "growing",
    ]);
  });

  it("gives every stage marked by hand before a harvest, and none after a later one reached", () => {
    expect(stagesLeadingUpTo(tomato, "first_harvest", ["planted"])).toEqual([
      "sprouted",
      "true_leaves",
      "growing",
      "flowering",
      "fruiting",
    ]);
    expect(stagesLeadingUpTo(tomato, "first_harvest", ["planted", "fruiting"])).toEqual([]);
  });

  it("leaves out stages that don't apply", () => {
    expect(
      stagesLeadingUpTo(
        { cropCategory: "leafy_green", plantingMethod: "transplant" },
        "first_harvest",
        ["planted"],
      ),
    ).toEqual(["true_leaves", "growing"]);
  });
});
