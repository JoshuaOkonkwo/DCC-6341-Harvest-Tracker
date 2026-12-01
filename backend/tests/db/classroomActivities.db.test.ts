import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/index.js";
import { activityRequirement, classroomActivity } from "../../src/db/schema/index.js";
import {
  changeActivity,
  createActivity,
  deleteActivity,
  getActivity,
  listActivitiesOfClassroom,
  type NewActivityInput,
} from "../../src/services/classroomActivityService.js";
import {
  changeClassroom,
  removeClassroomMember,
  takeGardenOffClassroom,
} from "../../src/services/classroomService.js";
import { changeMemberRole } from "../../src/services/organizationMemberService.js";
import { findBuiltInRole } from "../../src/repositories/resourceRoleRepository.js";
import type { ActivityWhen } from "../../src/repositories/classroomActivityRepository.js";
import { listClassroomMembers } from "../../src/repositories/classroomRepository.js";
import { errorMessage, errorStatus } from "./support/errors.js";
import { createFixtures } from "./support/fixtures.js";
import { createSchool, inDays, recordSubmission } from "./support/school.js";

// D6HT-90 to D6HT-93: classroom activities, their requirements and linked garden, and publishing
// (docs/api.md, Classroom activities).

const fixtures = createFixtures();
afterEach(() => fixtures.cleanup());

const PAGE = { when: "upcoming" as const, limit: 20 };

function draft(overrides: Partial<NewActivityInput> = {}): NewActivityInput {
  return {
    title: "Measure the tomatoes",
    instructions: "Measure the height of each plant.",
    dueAt: inDays(7),
    requirements: [{ requirementType: "measurement", metricName: "height", minimumCount: 1 }],
    ...overrides,
  };
}

async function titlesFor(userId: string, classroomId: string, when: ActivityWhen = "upcoming") {
  const page = await listActivitiesOfClassroom(userId, classroomId, { ...PAGE, when });
  return page.items.map((item) => item.title);
}

describe("createActivity", () => {
  it("lets a class's educator create a draft with requirements and a linked bed", async () => {
    const school = await createSchool(fixtures);
    const dueAt = inDays(7);

    const created = await createActivity(school.teacher.userId, school.biology.id, {
      title: "Measure the tomatoes",
      instructions: "Measure the height of each plant.",
      dueAt,
      link: { kind: "bed", id: school.bed.id },
      requirements: [
        {
          requirementType: "measurement",
          metricName: "height",
          expectedUnit: "cm",
          minimumCount: 3,
        },
        { requirementType: "observation", minimumCount: 1, instructions: "Note any pests" },
        { requirementType: "photo", minimumCount: 2 },
      ],
    });

    expect(created).toMatchObject({
      classroomId: school.biology.id,
      title: "Measure the tomatoes",
      status: "draft",
      publishedAt: null,
      createdByUserId: school.teacher.userId,
      hasSubmissions: false,
      link: {
        kind: "bed",
        gardenId: school.classGarden.id,
        gardenName: "School garden",
        gardenBedId: school.bed.id,
        bedName: "Bed A",
        plantingId: null,
        canView: true,
      },
    });
    expect(created.dueAt).toEqual(new Date(dueAt));
    expect(created.requirements.map((r) => [r.requirementType, r.minimumCount])).toEqual([
      ["measurement", 3],
      ["observation", 1],
      ["photo", 2],
    ]);
    expect(created.requirements[0]).toMatchObject({ metricName: "height", expectedUnit: "cm" });
    expect(created.requirements[1]).toMatchObject({
      metricName: null,
      expectedUnit: null,
      instructions: "Note any pests",
    });
    expect(created.actions).toEqual(["edit", "publish", "delete"]);
  });

  it("links a garden or a planting, and names the planting's crop and bed", async () => {
    const school = await createSchool(fixtures);

    const onGarden = await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ link: { kind: "garden", id: school.classGarden.id } }),
    );
    const onPlanting = await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ link: { kind: "planting", id: school.tomato.id } }),
    );
    const onNothing = await createActivity(school.teacher.userId, school.biology.id, draft());

    expect(onGarden.link).toMatchObject({ kind: "garden", gardenBedId: null, plantingId: null });
    expect(onPlanting.link).toMatchObject({
      kind: "planting",
      gardenId: school.classGarden.id,
      bedName: "Bed A",
      plantingId: school.tomato.id,
      cropName: "Tomato",
      variety: "Roma",
    });
    expect(onNothing.link).toBeNull();
  });

  it("can publish straight away", async () => {
    const school = await createSchool(fixtures);

    const created = await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ status: "published" }),
    );

    expect(created.status).toBe("published");
    expect(created.publishedAt).toBeInstanceOf(Date);
    expect(created.actions).toEqual(["view_participation", "edit", "close", "archive"]);
  });

  it("lets Managers and the owner create activities in any class", async () => {
    const school = await createSchool(fixtures);

    const byManager = await createActivity(school.manager.userId, school.biology.id, draft());
    const byOwner = await createActivity(school.owner, school.chemistry.id, draft());

    expect(byManager.status).toBe("draft");
    expect(byOwner.classroomId).toBe(school.chemistry.id);
  });

  it("refuses students and teachers of other classes, and hides the class from outsiders", async () => {
    const school = await createSchool(fixtures);
    const attempt = (userId: string) =>
      errorStatus(createActivity(userId, school.biology.id, draft()));

    expect([
      await attempt(school.student.userId),
      await attempt(school.otherTeacher.userId),
      await attempt(school.bystander.userId),
      await attempt(school.chemistryStudent.userId),
      await attempt(school.outsider),
    ]).toEqual([403, 403, 404, 404, 404]);
    expect(
      await errorMessage(createActivity(school.student.userId, school.biology.id, draft())),
    ).toBe("Only this class's educators and Managers can create activities.");
    expect(
      await db
        .select()
        .from(classroomActivity)
        .where(eq(classroomActivity.classroomId, school.biology.id)),
    ).toEqual([]);
  });

  it("stops an educator moved to Viewer at once", async () => {
    const school = await createSchool(fixtures);
    const viewer = await findBuiltInRole(db, "Viewer");
    if (!viewer) throw new Error("Viewer role is missing");
    await changeMemberRole(school.owner, school.teacher.membershipId, viewer.id);

    const status = await errorStatus(
      createActivity(school.teacher.userId, school.biology.id, draft()),
    );

    expect(status).toBe(403);
  });

  it("rejects a garden, bed, or planting outside the class's gardens with clear feedback", async () => {
    const school = await createSchool(fixtures);
    const create = (link: NewActivityInput["link"]) =>
      errorMessage(createActivity(school.teacher.userId, school.biology.id, draft({ link })));

    expect(await create({ kind: "garden", id: school.otherGarden.id })).toBe(
      "That garden isn't one of this class's gardens.",
    );
    expect(await create({ kind: "bed", id: school.otherBed.id })).toBe(
      "That bed isn't in one of this class's gardens.",
    );
    expect(await create({ kind: "planting", id: school.otherPlanting.id })).toBe(
      "That planting isn't in one of this class's gardens.",
    );
    // An id that doesn't exist, or names the wrong kind of thing, gets the same answer.
    expect(await create({ kind: "bed", id: school.tomato.id })).toBe(
      "That bed isn't in one of this class's gardens.",
    );
    expect(
      await errorStatus(
        createActivity(
          school.teacher.userId,
          school.biology.id,
          draft({ link: { kind: "garden", id: school.otherGarden.id } }),
        ),
      ),
    ).toBe(404);
    expect(
      await db
        .select()
        .from(classroomActivity)
        .where(eq(classroomActivity.classroomId, school.biology.id)),
    ).toEqual([]);
  });

  it("rejects a class garden the educator can't see", async () => {
    const school = await createSchool(fixtures);
    await fixtures.hideGardenFromRole(school.classGarden.id, "Contributor");

    const status = await errorStatus(
      createActivity(
        school.teacher.userId,
        school.biology.id,
        draft({ link: { kind: "planting", id: school.tomato.id } }),
      ),
    );

    expect(status).toBe(404);
  });

  it("refuses a due date that has passed", async () => {
    const school = await createSchool(fixtures);

    const attempt = createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ dueAt: inDays(-1) }),
    );

    expect(await errorMessage(attempt)).toBe(
      "Invalid activity details: dueAt: Choose a due date that hasn't passed",
    );
  });

  it("won't publish an activity without requirements", async () => {
    const school = await createSchool(fixtures);

    const attempt = await errorStatus(
      createActivity(
        school.teacher.userId,
        school.biology.id,
        draft({ requirements: [], status: "published" }),
      ),
    );
    const saved = await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ requirements: [] }),
    );

    expect(attempt).toBe(409);
    expect(saved.status).toBe("draft");
  });

  it("refuses an archived class", async () => {
    const school = await createSchool(fixtures);
    await changeClassroom(school.owner, school.biology.id, { status: "archived" });

    const attempt = createActivity(school.teacher.userId, school.biology.id, draft());

    expect(await errorStatus(attempt)).toBe(409);
  });
});

describe("listActivitiesOfClassroom and getActivity", () => {
  it("shows educators every current activity, soonest due first", async () => {
    const school = await createSchool(fixtures);
    const make = (title: string, days: number, status: "draft" | "published" = "draft") =>
      createActivity(
        school.teacher.userId,
        school.biology.id,
        draft({ title, dueAt: inDays(days), status }),
      );
    await make("Later", 10, "published");
    await make("Sooner draft", 2);
    await make("Soonest", 1, "published");

    expect(await titlesFor(school.teacher.userId, school.biology.id)).toEqual([
      "Soonest",
      "Sooner draft",
      "Later",
    ]);
    expect(await titlesFor(school.manager.userId, school.biology.id)).toHaveLength(3);
  });

  it("only shows students the published and closed activities of their own class", async () => {
    const school = await createSchool(fixtures);
    await createActivity(school.teacher.userId, school.biology.id, draft({ title: "Draft" }));
    const closing = await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ title: "Closed", status: "published" }),
    );
    await changeActivity(school.teacher.userId, closing.id, { status: "closed" });
    const archiving = await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ title: "Archived", status: "published" }),
    );
    await changeActivity(school.teacher.userId, archiving.id, { status: "archived" });
    await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ title: "Open", status: "published", dueAt: inDays(8) }),
    );
    await createActivity(
      school.owner,
      school.chemistry.id,
      draft({ title: "Chemistry homework", status: "published" }),
    );

    expect(await titlesFor(school.student.userId, school.biology.id)).toEqual(["Open"]);
    expect(await titlesFor(school.student.userId, school.biology.id, "past")).toEqual(["Closed"]);
    expect(await titlesFor(school.chemistryStudent.userId, school.chemistry.id)).toEqual([
      "Chemistry homework",
    ]);
    expect(
      await errorStatus(
        listActivitiesOfClassroom(school.chemistryStudent.userId, school.biology.id, PAGE),
      ),
    ).toBe(404);
    expect(
      await errorStatus(
        listActivitiesOfClassroom(school.student.userId, school.biology.id, {
          ...PAGE,
          when: "archived",
        }),
      ),
    ).toBe(403);
    expect(await titlesFor(school.teacher.userId, school.biology.id, "archived")).toEqual([
      "Archived",
    ]);
  });

  it("hides drafts and archived activities from students as if they didn't exist", async () => {
    const school = await createSchool(fixtures);
    const hidden = await createActivity(school.teacher.userId, school.biology.id, draft());

    expect(await errorStatus(getActivity(school.student.userId, hidden.id))).toBe(404);
    expect(await errorStatus(getActivity(school.otherTeacher.userId, hidden.id))).toBe(404);

    await changeActivity(school.teacher.userId, hidden.id, { status: "published" });
    const seen = await getActivity(school.student.userId, hidden.id);
    expect(seen).toMatchObject({ status: "published", actions: [] });
    expect(seen).not.toHaveProperty("hasSubmissions");

    await changeActivity(school.teacher.userId, hidden.id, { status: "archived" });
    expect(await errorStatus(getActivity(school.student.userId, hidden.id))).toBe(404);
  });

  it("keeps a class's activities from everyone outside it", async () => {
    const school = await createSchool(fixtures);
    const activity = await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ status: "published" }),
    );
    const attempt = (userId: string) => errorMessage(getActivity(userId, activity.id));

    expect(await attempt(school.chemistryStudent.userId)).toBe("Activity not found.");
    expect(await attempt(school.bystander.userId)).toBe("Activity not found.");
    expect(await attempt(school.outsider)).toBe("Activity not found.");
  });

  it("stops showing a class's activities to a student taken out of it", async () => {
    const school = await createSchool(fixtures);
    const activity = await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ status: "published" }),
    );
    const students = await listClassroomMembers(db, {
      classroomId: school.biology.id,
      role: "student",
      limit: 10,
    });
    const membership = students.items.find((s) => s.userId === school.student.userId);
    if (!membership) throw new Error("Student is missing");
    await removeClassroomMember(school.teacher.userId, membership.id);

    expect(await errorStatus(getActivity(school.student.userId, activity.id))).toBe(404);
  });

  it("tells a student whether they can open the linked garden", async () => {
    const school = await createSchool(fixtures);
    const activity = await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ status: "published", link: { kind: "planting", id: school.tomato.id } }),
    );
    await fixtures.hideGardenFromRole(school.classGarden.id, "Viewer");

    const seen = await getActivity(school.student.userId, activity.id);

    expect(seen.link).toMatchObject({ kind: "planting", cropName: "Tomato", canView: false });
  });

  it("pages through activities", async () => {
    const school = await createSchool(fixtures);
    for (const days of [1, 2, 3]) {
      await createActivity(
        school.teacher.userId,
        school.biology.id,
        draft({ title: `Day ${days}`, dueAt: inDays(days) }),
      );
    }

    const first = await listActivitiesOfClassroom(school.teacher.userId, school.biology.id, {
      ...PAGE,
      limit: 2,
    });
    const second = await listActivitiesOfClassroom(school.teacher.userId, school.biology.id, {
      ...PAGE,
      limit: 2,
      after: first.next ?? undefined,
    });

    expect(first.items.map((item) => item.title)).toEqual(["Day 1", "Day 2"]);
    expect(second.items.map((item) => item.title)).toEqual(["Day 3"]);
    expect(second.next).toBeNull();
  });

  it("splits the list into upcoming, overdue, and past, each in its own order", async () => {
    const school = await createSchool(fixtures);
    const make = async (title: string, days: number, status: "draft" | "published") =>
      createActivity(
        school.teacher.userId,
        school.biology.id,
        draft({ title, status, dueAt: inDays(days) }),
      );
    await make("Draft", 3, "draft");
    await make("Next week", 7, "published");
    await make("Tomorrow", 1, "published");
    // Publishing needs a due date still to come, so these are moved into the past afterwards.
    const lastWeek = await make("Last week", 2, "published");
    const yesterday = await make("Yesterday", 2, "published");
    const closed = await make("Closed", 2, "published");
    for (const [activity, days] of [
      [lastWeek, -7],
      [yesterday, -1],
      [closed, -3],
    ] as const) {
      await db
        .update(classroomActivity)
        .set({ dueAt: new Date(inDays(days)) })
        .where(eq(classroomActivity.id, activity.id));
    }
    await changeActivity(school.teacher.userId, closed.id, { status: "closed" });

    const { teacher, student } = school;
    expect(await titlesFor(teacher.userId, school.biology.id)).toEqual([
      "Tomorrow",
      "Draft",
      "Next week",
    ]);
    expect(await titlesFor(student.userId, school.biology.id)).toEqual(["Tomorrow", "Next week"]);
    expect(await titlesFor(student.userId, school.biology.id, "overdue")).toEqual([
      "Yesterday",
      "Last week",
    ]);
    expect(await titlesFor(student.userId, school.biology.id, "past")).toEqual(["Closed"]);
  });
});

describe("changeActivity", () => {
  it("edits the details, requirements, and link of a draft", async () => {
    const school = await createSchool(fixtures);
    const activity = await createActivity(school.teacher.userId, school.biology.id, draft());
    const dueAt = inDays(14);

    const changed = await changeActivity(school.teacher.userId, activity.id, {
      title: "Photograph the tomatoes",
      instructions: "Take photos from above.",
      dueAt,
      link: { kind: "garden", id: school.classGarden.id },
      requirements: [{ requirementType: "photo", minimumCount: 4 }],
    });

    expect(changed).toMatchObject({
      title: "Photograph the tomatoes",
      instructions: "Take photos from above.",
      link: { kind: "garden" },
      status: "draft",
    });
    expect(changed.dueAt).toEqual(new Date(dueAt));
    expect(changed.requirements).toMatchObject([{ requirementType: "photo", minimumCount: 4 }]);
    const stored = await db
      .select()
      .from(activityRequirement)
      .where(eq(activityRequirement.classroomActivityId, activity.id));
    expect(stored).toHaveLength(1);
  });

  it("clears the link, and leaves what wasn't sent alone", async () => {
    const school = await createSchool(fixtures);
    const activity = await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ link: { kind: "bed", id: school.bed.id } }),
    );

    const changed = await changeActivity(school.teacher.userId, activity.id, { link: null });

    expect(changed.link).toBeNull();
    expect(changed.title).toBe("Measure the tomatoes");
    expect(changed.requirements).toHaveLength(1);
  });

  it("publishes, closes, reopens, archives, and brings an activity back", async () => {
    const school = await createSchool(fixtures);
    const activity = await createActivity(school.teacher.userId, school.biology.id, draft());
    const move = (status: "published" | "closed" | "archived") =>
      changeActivity(school.teacher.userId, activity.id, { status });

    const published = await move("published");
    expect(published.status).toBe("published");
    expect(published.publishedAt).toBeInstanceOf(Date);

    const closed = await move("closed");
    expect(closed.actions).toEqual(["view_participation", "edit", "reopen", "archive"]);

    const reopened = await move("published");
    expect(reopened.status).toBe("published");
    // Reopening keeps when it was first published.
    expect(reopened.publishedAt).toEqual(published.publishedAt);

    const archived = await move("archived");
    expect(archived.actions).toEqual(["view_participation", "unarchive"]);

    const back = await move("closed");
    expect(back.status).toBe("closed");
  });

  it("refuses moves the lifecycle doesn't allow", async () => {
    const school = await createSchool(fixtures);
    const activity = await createActivity(school.teacher.userId, school.biology.id, draft());
    const move = (status: "draft" | "published" | "closed" | "archived") =>
      errorMessage(changeActivity(school.teacher.userId, activity.id, { status }));

    expect(await move("closed")).toBe("A draft activity can't be made closed.");
    expect(await move("archived")).toBe("A draft activity can't be made archived.");
    await changeActivity(school.teacher.userId, activity.id, { status: "published" });
    expect(await move("draft")).toBe("A published activity can't be made draft.");
  });

  it("won't publish a draft with no requirements or a due date that has passed", async () => {
    const school = await createSchool(fixtures);
    const empty = await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ requirements: [] }),
    );
    const late = await createActivity(school.teacher.userId, school.biology.id, draft());
    await db
      .update(classroomActivity)
      .set({ dueAt: new Date(inDays(-1)) })
      .where(eq(classroomActivity.id, late.id));

    expect(
      await errorMessage(changeActivity(school.teacher.userId, empty.id, { status: "published" })),
    ).toBe("Add at least one requirement before publishing.");
    expect(
      await errorMessage(changeActivity(school.teacher.userId, late.id, { status: "published" })),
    ).toBe("The due date has passed. Choose a later one before publishing.");

    // Adding requirements in the same change is enough.
    const fixed = await changeActivity(school.teacher.userId, empty.id, {
      status: "published",
      requirements: [{ requirementType: "observation", minimumCount: 1 }],
    });
    expect(fixed.status).toBe("published");
  });

  it("can reopen an activity whose due date has passed, so late work can come in", async () => {
    const school = await createSchool(fixtures);
    const activity = await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ status: "published" }),
    );
    await changeActivity(school.teacher.userId, activity.id, { status: "closed" });
    await db
      .update(classroomActivity)
      .set({ dueAt: new Date(inDays(-1)) })
      .where(eq(classroomActivity.id, activity.id));

    const reopened = await changeActivity(school.teacher.userId, activity.id, {
      status: "published",
    });

    expect(reopened.status).toBe("published");
  });

  it("fixes requirements and the link once a student has started, but not the details", async () => {
    const school = await createSchool(fixtures);
    const activity = await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ status: "published" }),
    );
    await recordSubmission({
      activityId: activity.id,
      studentUserId: school.student.userId,
      status: "draft",
    });

    const requirements = await errorStatus(
      changeActivity(school.teacher.userId, activity.id, {
        requirements: [{ requirementType: "photo", minimumCount: 1 }],
      }),
    );
    const link = await errorStatus(
      changeActivity(school.teacher.userId, activity.id, { link: null }),
    );
    const details = await changeActivity(school.teacher.userId, activity.id, {
      instructions: "Measure each plant twice.",
      dueAt: inDays(9),
    });

    expect(requirements).toBe(409);
    expect(link).toBe(409);
    expect(details).toMatchObject({
      instructions: "Measure each plant twice.",
      hasSubmissions: true,
    });
  });

  it("re-checks a new link, and refuses one outside the class", async () => {
    const school = await createSchool(fixtures);
    const activity = await createActivity(school.teacher.userId, school.biology.id, draft());

    const attempt = changeActivity(school.teacher.userId, activity.id, {
      link: { kind: "planting", id: school.otherPlanting.id },
    });

    expect(await errorMessage(attempt)).toBe("That planting isn't in one of this class's gardens.");
    expect((await getActivity(school.teacher.userId, activity.id)).link).toBeNull();
  });

  it("keeps a link after the garden is taken off the class", async () => {
    const school = await createSchool(fixtures);
    const activity = await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ link: { kind: "bed", id: school.bed.id } }),
    );
    await takeGardenOffClassroom(school.owner, school.biology.id, school.classGarden.id);

    const changed = await changeActivity(school.teacher.userId, activity.id, { title: "Renamed" });

    expect(changed.link).toMatchObject({ kind: "bed", gardenBedId: school.bed.id });
  });

  it("refuses a due date that has passed", async () => {
    const school = await createSchool(fixtures);
    const activity = await createActivity(school.teacher.userId, school.biology.id, draft());

    const attempt = changeActivity(school.teacher.userId, activity.id, { dueAt: inDays(-2) });

    expect(await errorStatus(attempt)).toBe(400);
  });

  it("only lets an archived activity be brought back", async () => {
    const school = await createSchool(fixtures);
    const activity = await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ status: "published" }),
    );
    await changeActivity(school.teacher.userId, activity.id, { status: "archived" });

    const attempt = changeActivity(school.teacher.userId, activity.id, { title: "New title" });

    expect(await errorMessage(attempt)).toBe("Bring the activity back before changing it.");
  });

  it("refuses everyone but the class's educators and Managers", async () => {
    const school = await createSchool(fixtures);
    const activity = await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ status: "published" }),
    );
    const attempt = (userId: string) =>
      errorStatus(changeActivity(userId, activity.id, { title: "Hacked" }));

    expect([
      await attempt(school.student.userId),
      await attempt(school.otherTeacher.userId),
      await attempt(school.chemistryStudent.userId),
      await attempt(school.outsider),
      await attempt(school.manager.userId),
    ]).toEqual([403, 403, 404, 404, undefined]);
    expect((await getActivity(school.teacher.userId, activity.id)).title).toBe("Hacked");
  });

  it("refuses changes while the class is archived, but still shows the activity", async () => {
    const school = await createSchool(fixtures);
    const activity = await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ status: "published" }),
    );
    await changeClassroom(school.owner, school.biology.id, { status: "archived" });

    const attempt = await errorStatus(
      changeActivity(school.teacher.userId, activity.id, { status: "closed" }),
    );
    const seen = await getActivity(school.teacher.userId, activity.id);

    expect(attempt).toBe(409);
    expect(seen.actions).toEqual(["view_participation"]);
  });
});

describe("deleteActivity", () => {
  it("deletes a draft and its requirements", async () => {
    const school = await createSchool(fixtures);
    const activity = await createActivity(school.teacher.userId, school.biology.id, draft());

    await deleteActivity(school.teacher.userId, activity.id);

    expect(await errorStatus(getActivity(school.teacher.userId, activity.id))).toBe(404);
    expect(
      await db
        .select()
        .from(activityRequirement)
        .where(eq(activityRequirement.classroomActivityId, activity.id)),
    ).toEqual([]);
  });

  it("keeps published activities, which are archived instead", async () => {
    const school = await createSchool(fixtures);
    const activity = await createActivity(
      school.teacher.userId,
      school.biology.id,
      draft({ status: "published" }),
    );

    const attempt = deleteActivity(school.teacher.userId, activity.id);

    expect(await errorMessage(attempt)).toBe(
      "Only drafts can be deleted. Archive the activity instead.",
    );
  });

  it("refuses students and hides drafts from them", async () => {
    const school = await createSchool(fixtures);
    const hidden = await createActivity(school.teacher.userId, school.biology.id, draft());

    expect(await errorStatus(deleteActivity(school.student.userId, hidden.id))).toBe(404);
    expect(await errorStatus(deleteActivity(school.outsider, hidden.id))).toBe(404);
    expect((await getActivity(school.teacher.userId, hidden.id)).id).toBe(hidden.id);
  });
});
