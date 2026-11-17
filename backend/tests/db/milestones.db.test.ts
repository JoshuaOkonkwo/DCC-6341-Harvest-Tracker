import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { milestone, milestoneView } from "../../src/db/schema/index.js";
import { createGarden } from "../../src/services/gardenService.js";
import {
  listMilestones,
  markStage,
  recordMilestoneViews,
  unmarkMilestone,
} from "../../src/services/milestoneService.js";
import { deletePlanting, updatePlanting } from "../../src/services/plantingService.js";
import { addBed, createPlanting } from "./support/beds.js";
import { errorMessage, errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";

// D6HT-43: growth-stage milestones on a planting, from the client's stages (docs/data-model.md,
// Milestone; docs/api.md, Milestones). Harvest stages are tested with harvests, in harvests.db.test.ts.

const fixtures = createFixtures();

afterEach(async () => {
  await fixtures.cleanup();
});

// Planting dates are calendar days stored at noon UTC, as the app sends them.
const PLANTED_AT = "2026-03-15T12:00:00.000Z";
const INVALID = "Invalid milestone details: reachedAt:";

type Crop = {
  cropCategory?: "leafy_green" | "fruiting" | "root";
  plantingMethod?: "seed" | "transplant";
};

async function personalSetup(crop: Crop = {}) {
  const ownerId = await fixtures.user("Maya", "Lopez");
  const garden = await createGarden(ownerId, { name: "Back yard" });
  fixtures.trackGarden(garden.id);
  const bed = await addBed(ownerId, garden.id, { name: "Bed A" });
  const planting = await createPlanting(ownerId, bed.id, {
    cropName: "Tomato",
    plantedAt: PLANTED_AT,
    initialQuantity: "6",
    initialQuantityUnit: "plants",
    ...crop,
  });
  return { ownerId, planting };
}

// A standard organization's Manager, Contributor and Viewer, with a planting in its garden.
async function organizationSetup() {
  const manager = await fixtures.user("Maya", "Lopez");
  const { organization } = await fixtures.organizationWithManager(manager);
  const contributor = await fixtures.user("Cal", "Contributor");
  const viewer = await fixtures.user("Vic", "Viewer");
  await fixtures.member(organization.id, contributor, "Contributor");
  await fixtures.member(organization.id, viewer, "Viewer");
  const garden = await fixtures.organizationGarden(organization.id, manager);
  const bed = await addBed(manager, garden.id, { name: "Bed A" });
  const planting = await createPlanting(manager, bed.id, {
    cropName: "Tomato",
    plantedAt: PLANTED_AT,
    initialQuantity: "6",
    initialQuantityUnit: "plants",
  });
  return { manager, contributor, viewer, planting };
}

async function reachedStages(userId: string, plantingId: string) {
  const { stages } = await listMilestones(userId, plantingId);
  return stages.filter((s) => s.milestone !== null).map((s) => s.stage);
}

function milestoneOf(plantingId: string, stage: "planted" | "crop_completed") {
  return db.query.milestone.findFirst({
    where: (m, { and, eq: equals }) =>
      and(equals(m.plantingId, plantingId), equals(m.stage, stage)),
  });
}

describe("adding a planting", () => {
  it("reaches the planted stage on its planting date, recorded by who added it", async () => {
    const { ownerId, planting } = await personalSetup();

    const planted = await milestoneOf(planting.id, "planted");

    expect(planted).toMatchObject({
      stage: "planted",
      reachedAt: new Date(PLANTED_AT),
      recordedByUserId: ownerId,
    });
  });

  it("saves the crop category and planting method", async () => {
    const { planting } = await personalSetup({
      cropCategory: "root",
      plantingMethod: "transplant",
    });

    expect(planting).toMatchObject({ cropCategory: "root", plantingMethod: "transplant" });
  });
});

describe("listing a planting's stages", () => {
  it("lists every stage of a fruiting crop from seed, in order, with the ones reached", async () => {
    const { ownerId, planting } = await personalSetup();

    const { stages } = await listMilestones(ownerId, planting.id);

    expect(stages.map((s) => [s.stage, s.markedByHand])).toEqual([
      ["planted", false],
      ["sprouted", true],
      ["true_leaves", true],
      ["growing", true],
      ["flowering", true],
      ["fruiting", true],
      ["first_harvest", false],
      ["continued_harvest", false],
      ["crop_completed", false],
    ]);
    expect(stages[0]?.milestone).toMatchObject({ stage: "planted", recordedByUserId: ownerId });
    expect(stages.slice(1).every((s) => s.milestone === null)).toBe(true);
  });

  it("lists only the stages that fit the crop and how it was started", async () => {
    const { ownerId, planting } = await personalSetup({
      cropCategory: "root",
      plantingMethod: "transplant",
    });

    const { stages } = await listMilestones(ownerId, planting.id);

    expect(stages.map((s) => s.stage)).toEqual([
      "planted",
      "true_leaves",
      "growing",
      "first_harvest",
      "crop_completed",
    ]);
  });

  it("celebrates the latest stage the caller hasn't seen, until they've seen it", async () => {
    const { manager, viewer, planting } = await organizationSetup();
    await markStage(manager, planting.id, {
      stage: "sprouted",
      reachedAt: "2026-03-25T12:00:00.000Z",
    });
    const leaves = await markStage(manager, planting.id, {
      stage: "true_leaves",
      reachedAt: "2026-04-02T12:00:00.000Z",
    });

    expect((await listMilestones(viewer, planting.id)).celebrate).toEqual(leaves);

    await recordMilestoneViews(viewer, planting.id);

    expect((await listMilestones(viewer, planting.id)).celebrate).toBeNull();
  });

  it("doesn't celebrate a stage for the person who marked it", async () => {
    const { manager, planting } = await organizationSetup();
    await recordMilestoneViews(manager, planting.id);

    await markStage(manager, planting.id, {
      stage: "growing",
      reachedAt: "2026-04-10T12:00:00.000Z",
    });

    expect((await listMilestones(manager, planting.id)).celebrate).toBeNull();
  });

  it("lets anyone who can view the garden, and hides it from everyone else", async () => {
    const { viewer, planting } = await organizationSetup();
    const stranger = await fixtures.user("Sue", "Stranger");

    expect((await listMilestones(viewer, planting.id)).stages).toHaveLength(9);
    expect(await errorStatus(listMilestones(stranger, planting.id))).toBe(404);
    expect(await errorMessage(listMilestones(stranger, planting.id))).toBe("Planting not found.");
    expect(await errorStatus(recordMilestoneViews(stranger, planting.id))).toBe(404);
  });
});

describe("marking a stage", () => {
  it("saves it, recorded by the person who marked it", async () => {
    const { ownerId, planting } = await personalSetup();

    const marked = await markStage(ownerId, planting.id, {
      stage: "true_leaves",
      reachedAt: "2026-04-02T15:00:00.000Z",
    });

    expect(marked).toMatchObject({
      stage: "true_leaves",
      reachedAt: new Date("2026-04-02T15:00:00.000Z"),
      recordedByUserId: ownerId,
    });
    expect(await reachedStages(ownerId, planting.id)).toEqual([
      "planted",
      "sprouted",
      "true_leaves",
    ]);
  });

  it("also marks the stages leading up to it that weren't reached, on the same date", async () => {
    const { ownerId, planting } = await personalSetup();
    await markStage(ownerId, planting.id, {
      stage: "sprouted",
      reachedAt: "2026-03-25T12:00:00.000Z",
    });

    await markStage(ownerId, planting.id, {
      stage: "flowering",
      reachedAt: "2026-05-01T12:00:00.000Z",
    });

    const { stages } = await listMilestones(ownerId, planting.id);
    const dates = Object.fromEntries(
      stages.filter((s) => s.milestone).map((s) => [s.stage, s.milestone?.reachedAt.toISOString()]),
    );
    expect(dates).toEqual({
      planted: PLANTED_AT,
      sprouted: "2026-03-25T12:00:00.000Z",
      true_leaves: "2026-05-01T12:00:00.000Z",
      growing: "2026-05-01T12:00:00.000Z",
      flowering: "2026-05-01T12:00:00.000Z",
    });
  });

  it("leaves out stages that don't apply while filling in, such as sprouted for a transplant", async () => {
    const { ownerId, planting } = await personalSetup({
      cropCategory: "leafy_green",
      plantingMethod: "transplant",
    });

    await markStage(ownerId, planting.id, {
      stage: "growing",
      reachedAt: "2026-04-10T12:00:00.000Z",
    });

    expect(await reachedStages(ownerId, planting.id)).toEqual([
      "planted",
      "true_leaves",
      "growing",
    ]);
  });

  it("congratulates everyone else on the stage marked, not on those filled in or earlier", async () => {
    const { manager, viewer, planting } = await organizationSetup();
    await recordMilestoneViews(viewer, planting.id);

    const marked = await markStage(manager, planting.id, {
      stage: "growing",
      reachedAt: "2026-04-10T12:00:00.000Z",
    });

    expect((await listMilestones(viewer, planting.id)).celebrate).toEqual(marked);
    // They've seen growing's, so not planted's, which they never opened the planting for.
    expect((await listMilestones(manager, planting.id)).celebrate).toBeNull();
  });

  it("accepts the morning of the planting day, in a time zone ahead of UTC", async () => {
    const { ownerId, planting } = await personalSetup();

    const res = markStage(ownerId, planting.id, {
      stage: "sprouted",
      reachedAt: "2026-03-14T20:00:00.000Z",
    });

    expect(await errorStatus(res)).toBeUndefined();
  });

  it.each([
    ["in the future", "2099-01-01T00:00:00.000Z", `${INVALID} Can't be in the future`],
    [
      "before the planting date",
      "2026-03-01T12:00:00.000Z",
      `${INVALID} Can't be before the planting date (2026-03-15)`,
    ],
  ])("refuses a date %s", async (_case, reachedAt, message) => {
    const { ownerId, planting } = await personalSetup();

    const res = markStage(ownerId, planting.id, { stage: "growing", reachedAt });

    expect(await errorMessage(res)).toBe(message);
    expect(await reachedStages(ownerId, planting.id)).toEqual(["planted"]);
  });

  it("refuses a date before the stage before it, and saves none of the stages", async () => {
    const { ownerId, planting } = await personalSetup();
    await markStage(ownerId, planting.id, {
      stage: "true_leaves",
      reachedAt: "2026-04-02T12:00:00.000Z",
    });

    const res = await errorMessage(
      markStage(ownerId, planting.id, {
        stage: "flowering",
        reachedAt: "2026-04-01T12:00:00.000Z",
      }),
    );

    expect(res).toBe(`${INVALID} Can't be before True leaves (reached 2026-04-02)`);
    expect(await reachedStages(ownerId, planting.id)).toEqual([
      "planted",
      "sprouted",
      "true_leaves",
    ]);
  });

  it("refuses a date after a later stage, for a planting marked before stages were filled in", async () => {
    const { ownerId, planting } = await personalSetup();
    await db.insert(milestone).values({
      plantingId: planting.id,
      stage: "flowering",
      reachedAt: new Date("2026-05-01T12:00:00.000Z"),
      recordedByUserId: ownerId,
    });

    const res = await errorMessage(
      markStage(ownerId, planting.id, { stage: "growing", reachedAt: "2026-05-02T12:00:00.000Z" }),
    );

    expect(res).toBe(`${INVALID} Can't be after Flowering (reached 2026-05-01)`);
  });

  it("refuses a stage already reached with 409", async () => {
    const { ownerId, planting } = await personalSetup();
    await markStage(ownerId, planting.id, {
      stage: "growing",
      reachedAt: "2026-04-10T12:00:00.000Z",
    });

    const again = markStage(ownerId, planting.id, {
      stage: "growing",
      reachedAt: "2026-04-11T12:00:00.000Z",
    });

    expect(await errorStatus(again)).toBe(409);
    expect(await errorMessage(again)).toBe("This planting already reached Growing.");
  });

  it("lets only one of two people marking the same stage at once succeed", async () => {
    const { manager, contributor, planting } = await organizationSetup();
    const input = { stage: "growing" as const, reachedAt: "2026-04-10T12:00:00.000Z" };

    const results = await Promise.all([
      errorStatus(markStage(manager, planting.id, input)),
      errorStatus(markStage(contributor, planting.id, input)),
    ]);

    expect(results.sort()).toEqual([409, undefined]);
  });

  it.each([
    [
      { cropCategory: "root" as const },
      "flowering" as const,
      "Flowering doesn't apply to root crops.",
    ],
    [
      { cropCategory: "leafy_green" as const },
      "fruiting" as const,
      "Fruiting doesn't apply to leafy greens.",
    ],
    [
      { plantingMethod: "transplant" as const },
      "sprouted" as const,
      "A transplant doesn't sprout.",
    ],
  ])("refuses a stage that doesn't apply (%o, %s)", async (crop, stage, message) => {
    const { ownerId, planting } = await personalSetup(crop);

    const res = markStage(ownerId, planting.id, { stage, reachedAt: "2026-04-10T12:00:00.000Z" });

    expect(await errorStatus(res)).toBe(400);
    expect(await errorMessage(res)).toBe(message);
  });

  it.each([
    ["planted", "Planted is reached when the planting is added."],
    ["first_harvest", "First harvest is reached by recording a harvest."],
    ["continued_harvest", "Continued harvest is reached by recording a second harvest."],
    ["crop_completed", "Crop completed is reached by finishing the planting."],
  ] as const)("refuses to mark %s by hand", async (stage, message) => {
    const { ownerId, planting } = await personalSetup();

    const res = markStage(ownerId, planting.id, { stage, reachedAt: "2026-04-10T12:00:00.000Z" });

    expect(await errorStatus(res)).toBe(400);
    expect(await errorMessage(res)).toBe(message);
  });

  it("needs add_milestone: a Contributor can, a Viewer gets 403, anyone else 404", async () => {
    const { contributor, viewer, planting } = await organizationSetup();
    const stranger = await fixtures.user("Sue", "Stranger");
    const input = { stage: "growing" as const, reachedAt: "2026-04-10T12:00:00.000Z" };

    expect(await errorStatus(markStage(viewer, planting.id, input))).toBe(403);
    expect(await errorStatus(markStage(stranger, planting.id, input))).toBe(404);
    expect(await errorStatus(markStage(contributor, planting.id, input))).toBeUndefined();
  });

  it("checks access before the stage, so a hidden planting gives nothing away", async () => {
    const { planting } = await personalSetup({ cropCategory: "root" });
    const stranger = await fixtures.user("Sue", "Stranger");

    const res = markStage(stranger, planting.id, {
      stage: "flowering",
      reachedAt: "2026-04-10T12:00:00.000Z",
    });

    expect(await errorMessage(res)).toBe("Planting not found.");
  });
});

describe("unmarking a stage", () => {
  it("removes a stage marked by hand, and who has seen it, so marking it again pops up again", async () => {
    const { manager, viewer, planting } = await organizationSetup();
    const marked = await markStage(manager, planting.id, {
      stage: "growing",
      reachedAt: "2026-04-10T12:00:00.000Z",
    });
    await recordMilestoneViews(viewer, planting.id);

    await unmarkMilestone(manager, marked.id);

    expect(await reachedStages(manager, planting.id)).toEqual([
      "planted",
      "sprouted",
      "true_leaves",
    ]);
    expect(
      await db.select().from(milestoneView).where(eq(milestoneView.milestoneId, marked.id)),
    ).toEqual([]);
    const again = await markStage(manager, planting.id, {
      stage: "growing",
      reachedAt: "2026-04-12T12:00:00.000Z",
    });
    expect((await listMilestones(viewer, planting.id)).celebrate?.id).toBe(again.id);
  });

  it("also unmarks every later stage marked by hand, but not those reached automatically", async () => {
    const { ownerId, planting } = await personalSetup();
    await markStage(ownerId, planting.id, {
      stage: "fruiting",
      reachedAt: "2026-05-10T12:00:00.000Z",
    });
    await updatePlanting(ownerId, planting.id, { status: "completed" });
    const { stages } = await listMilestones(ownerId, planting.id);
    const leaves = stages.find((s) => s.stage === "true_leaves")?.milestone;

    await unmarkMilestone(ownerId, leaves?.id ?? "");

    expect(await reachedStages(ownerId, planting.id)).toEqual([
      "planted",
      "sprouted",
      "crop_completed",
    ]);
  });

  it("refuses a stage reached automatically with 409", async () => {
    const { ownerId, planting } = await personalSetup();
    const planted = await milestoneOf(planting.id, "planted");

    const res = unmarkMilestone(ownerId, planted?.id ?? "");

    expect(await errorStatus(res)).toBe(409);
    expect(await errorMessage(res)).toBe(
      "Planted is reached when the planting is added. It can't be unmarked.",
    );
  });

  it("needs add_milestone: a Viewer gets 403, anyone else and a missing one 404", async () => {
    const { manager, viewer, planting } = await organizationSetup();
    const stranger = await fixtures.user("Sue", "Stranger");
    const marked = await markStage(manager, planting.id, {
      stage: "growing",
      reachedAt: "2026-04-10T12:00:00.000Z",
    });

    expect(await errorStatus(unmarkMilestone(viewer, marked.id))).toBe(403);
    expect(await errorMessage(unmarkMilestone(stranger, marked.id))).toBe("Milestone not found.");
    expect(
      await errorMessage(unmarkMilestone(manager, "00000000-0000-4000-8000-000000000000")),
    ).toBe("Milestone not found.");
    expect(await reachedStages(manager, planting.id)).toEqual([
      "planted",
      "sprouted",
      "true_leaves",
      "growing",
    ]);
  });
});

describe("stages that follow the planting", () => {
  it("reaches crop completed when the planting is finished, and removes it when reopened", async () => {
    const { ownerId, planting } = await personalSetup();

    const finished = await updatePlanting(ownerId, planting.id, { status: "completed" });

    const completed = await milestoneOf(planting.id, "crop_completed");
    expect(completed).toMatchObject({ reachedAt: finished.endedAt, recordedByUserId: ownerId });

    await updatePlanting(ownerId, planting.id, { status: "active" });

    expect(await milestoneOf(planting.id, "crop_completed")).toBeUndefined();
  });

  it("moves planted with the planting date", async () => {
    const { ownerId, planting } = await personalSetup();

    await updatePlanting(ownerId, planting.id, { plantedAt: "2026-03-20T12:00:00.000Z" });

    expect((await milestoneOf(planting.id, "planted"))?.reachedAt).toEqual(
      new Date("2026-03-20T12:00:00.000Z"),
    );
  });

  it("refuses a planting date after a stage marked by hand", async () => {
    const { ownerId, planting } = await personalSetup();
    await markStage(ownerId, planting.id, {
      stage: "sprouted",
      reachedAt: "2026-03-20T12:00:00.000Z",
    });

    const res = updatePlanting(ownerId, planting.id, { plantedAt: "2026-03-25T12:00:00.000Z" });

    expect(await errorStatus(res)).toBe(409);
    expect(await errorMessage(res)).toBe(
      "Sprouted was reached on 2026-03-20, before that planting date.",
    );
  });

  it("refuses a crop category or method that rules out a stage reached", async () => {
    const { ownerId, planting } = await personalSetup();
    await markStage(ownerId, planting.id, {
      stage: "sprouted",
      reachedAt: "2026-03-20T12:00:00.000Z",
    });
    await markStage(ownerId, planting.id, {
      stage: "flowering",
      reachedAt: "2026-04-20T12:00:00.000Z",
    });
    await markStage(ownerId, planting.id, {
      stage: "fruiting",
      reachedAt: "2026-05-01T12:00:00.000Z",
    });

    const toRoot = updatePlanting(ownerId, planting.id, { cropCategory: "root" });
    expect(await errorStatus(toRoot)).toBe(409);
    expect(await errorMessage(toRoot)).toBe(
      "This planting has reached Flowering and Fruiting, which don't apply to root crops. Unmark them first.",
    );
    const toTransplant = updatePlanting(ownerId, planting.id, { plantingMethod: "transplant" });
    expect(await errorMessage(toTransplant)).toBe(
      "This planting has reached Sprouted, which doesn't apply to a transplant. Unmark it first.",
    );
  });

  it("allows a change that keeps every stage reached", async () => {
    const { ownerId, planting } = await personalSetup();
    await markStage(ownerId, planting.id, {
      stage: "growing",
      reachedAt: "2026-04-10T12:00:00.000Z",
    });

    const updated = await updatePlanting(ownerId, planting.id, { cropCategory: "leafy_green" });

    expect(updated).toMatchObject({ cropCategory: "leafy_green" });
  });

  it("deletes a planting's milestones with it", async () => {
    const { ownerId, planting } = await personalSetup();
    await markStage(ownerId, planting.id, {
      stage: "growing",
      reachedAt: "2026-04-10T12:00:00.000Z",
    });

    await deletePlanting(ownerId, planting.id);

    expect(await db.select().from(milestone).where(eq(milestone.plantingId, planting.id))).toEqual(
      [],
    );
  });
});
