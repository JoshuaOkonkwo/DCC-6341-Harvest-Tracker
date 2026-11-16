import { and, asc, eq, exists, inArray, notExists, or } from "drizzle-orm";
import {
  capability,
  classroom,
  classroomGarden,
  classroomMembership,
  garden,
  organization,
  organizationMembership,
  profile,
  resourceRole,
  roleCapability,
} from "../db/schema/index.js";
import type { Executor } from "./executor.js";
import { afterCursor, createdAtText, toPage, type PageCursor } from "./keysetPage.js";

export type ClassroomRole = "educator" | "student";
export type ClassroomScope = "mine" | "all" | "archived";

export type NewClassroom = {
  organizationId: string;
  name: string;
  sectionLabel?: string;
  description?: string;
  color?: string;
  createdByUserId: string;
};

export type ClassroomChanges = {
  name?: string;
  sectionLabel?: string | null;
  description?: string | null;
  color?: string;
  status?: "active" | "archived";
};

const isActiveMembership = eq(organizationMembership.status, "active");

export async function insertClassroom(executor: Executor, values: NewClassroom) {
  const [created] = await executor.insert(classroom).values(values).returning();
  if (!created) throw new Error("Failed to create classroom");
  return created;
}

export async function findClassroom(executor: Executor, classroomId: string) {
  const [found] = await executor.select().from(classroom).where(eq(classroom.id, classroomId));
  return found;
}

// Archiving sets archived_at and making a class active again clears it, which the table's check
// constraint requires.
export async function updateClassroom(
  executor: Executor,
  classroomId: string,
  changes: ClassroomChanges,
) {
  const archive =
    changes.status === undefined
      ? {}
      : { archivedAt: changes.status === "archived" ? new Date() : null };
  const [updated] = await executor
    .update(classroom)
    .set({ ...changes, ...archive })
    .where(eq(classroom.id, classroomId))
    .returning();
  return updated;
}

// Its memberships and garden list go with it (ON DELETE CASCADE).
export async function removeClassroom(executor: Executor, classroomId: string) {
  const removed = await executor
    .delete(classroom)
    .where(eq(classroom.id, classroomId))
    .returning({ id: classroom.id });
  return removed.length > 0;
}

const classroomColumns = {
  id: classroom.id,
  organizationId: classroom.organizationId,
  name: classroom.name,
  sectionLabel: classroom.sectionLabel,
  description: classroom.description,
  color: classroom.color,
  status: classroom.status,
  archivedAt: classroom.archivedAt,
  createdAt: classroom.createdAt,
  updatedAt: classroom.updatedAt,
};

// The classes of an organization, oldest first:
// - mine: active classes the member is in
// - all: every active class
// - archived: every archived class
export async function listClassrooms(
  executor: Executor,
  options: {
    organizationId: string;
    organizationMembershipId: string;
    scope: ClassroomScope;
    limit: number;
    after?: PageCursor;
  },
) {
  const inClass = exists(
    executor
      .select({ id: classroomMembership.id })
      .from(classroomMembership)
      .where(
        and(
          eq(classroomMembership.classroomId, classroom.id),
          eq(classroomMembership.organizationMembershipId, options.organizationMembershipId),
        ),
      ),
  );
  const rows = await executor
    .select({ ...classroomColumns, createdAtExact: createdAtText(classroom.createdAt) })
    .from(classroom)
    .where(
      and(
        eq(classroom.organizationId, options.organizationId),
        eq(classroom.status, options.scope === "archived" ? "archived" : "active"),
        options.scope === "mine" ? inClass : undefined,
        afterCursor({ createdAt: classroom.createdAt, id: classroom.id }, options.after, "asc"),
      ),
    )
    .orderBy(asc(classroom.createdAt), asc(classroom.id))
    .limit(options.limit + 1);
  return toPage(rows, options.limit, (row) => row.id);
}

// For each class: its educators' names, how many students it has, and the member's own place in it.
// Only people whose organization membership is active count.
export async function describeClassrooms(
  executor: Executor,
  classroomIds: string[],
  organizationMembershipId: string,
) {
  if (classroomIds.length === 0) return new Map<string, ClassroomSummary>();
  const people = await executor
    .select({
      classroomId: classroomMembership.classroomId,
      organizationMembershipId: classroomMembership.organizationMembershipId,
      role: classroomMembership.role,
      userId: organizationMembership.userId,
      firstName: profile.firstName,
      lastName: profile.lastName,
    })
    .from(classroomMembership)
    .innerJoin(
      organizationMembership,
      eq(organizationMembership.id, classroomMembership.organizationMembershipId),
    )
    .innerJoin(profile, eq(profile.id, organizationMembership.userId))
    .where(and(inArray(classroomMembership.classroomId, classroomIds), isActiveMembership))
    .orderBy(asc(classroomMembership.createdAt), asc(classroomMembership.id));

  const summaries = new Map<string, ClassroomSummary>(
    classroomIds.map((id) => [id, { educators: [], studentCount: 0, myRole: null }]),
  );
  for (const person of people) {
    const summary = summaries.get(person.classroomId);
    if (!summary) continue;
    if (person.organizationMembershipId === organizationMembershipId) summary.myRole = person.role;
    if (person.role === "educator") {
      summary.educators.push({
        userId: person.userId,
        firstName: person.firstName,
        lastName: person.lastName,
      });
    } else {
      summary.studentCount += 1;
    }
  }
  return summaries;
}

export type ClassroomSummary = {
  educators: { userId: string; firstName: string; lastName: string }[];
  studentCount: number;
  myRole: ClassroomRole | null;
};

export async function findClassroomRole(
  executor: Executor,
  classroomId: string,
  organizationMembershipId: string,
) {
  const [row] = await executor
    .select({ role: classroomMembership.role })
    .from(classroomMembership)
    .where(
      and(
        eq(classroomMembership.classroomId, classroomId),
        eq(classroomMembership.organizationMembershipId, organizationMembershipId),
      ),
    );
  return row?.role;
}

export async function findClassroomMembership(executor: Executor, classroomMembershipId: string) {
  const [row] = await executor
    .select()
    .from(classroomMembership)
    .where(eq(classroomMembership.id, classroomMembershipId));
  return row;
}

// A class's educators or students, oldest first, with their names. Only people whose organization
// membership is active are listed.
export async function listClassroomMembers(
  executor: Executor,
  options: { classroomId: string; role: ClassroomRole; limit: number; after?: PageCursor },
) {
  const rows = await executor
    .select({
      id: classroomMembership.id,
      organizationMembershipId: classroomMembership.organizationMembershipId,
      userId: organizationMembership.userId,
      firstName: profile.firstName,
      lastName: profile.lastName,
      role: classroomMembership.role,
      createdAtExact: createdAtText(classroomMembership.createdAt),
    })
    .from(classroomMembership)
    .innerJoin(
      organizationMembership,
      eq(organizationMembership.id, classroomMembership.organizationMembershipId),
    )
    .innerJoin(profile, eq(profile.id, organizationMembership.userId))
    .where(
      and(
        eq(classroomMembership.classroomId, options.classroomId),
        eq(classroomMembership.role, options.role),
        isActiveMembership,
        afterCursor(
          { createdAt: classroomMembership.createdAt, id: classroomMembership.id },
          options.after,
          "asc",
        ),
      ),
    )
    .orderBy(asc(classroomMembership.createdAt), asc(classroomMembership.id))
    .limit(options.limit + 1);
  return toPage(rows, options.limit, (row) => row.id);
}

// Active members of the organization who aren't in the class, oldest membership first. With
// onlyTeachers, only those whose role has teach_classes, and the owner, who holds every capability.
export async function listClassroomCandidates(
  executor: Executor,
  options: {
    organizationId: string;
    classroomId: string;
    onlyTeachers: boolean;
    limit: number;
    after?: PageCursor;
  },
) {
  const rolesThatTeach = executor
    .select({ id: roleCapability.resourceRoleId })
    .from(roleCapability)
    .innerJoin(capability, eq(capability.id, roleCapability.capabilityId))
    .where(eq(capability.key, "teach_classes"));
  const alreadyIn = executor
    .select({ id: classroomMembership.id })
    .from(classroomMembership)
    .where(
      and(
        eq(classroomMembership.classroomId, options.classroomId),
        eq(classroomMembership.organizationMembershipId, organizationMembership.id),
      ),
    );
  const rows = await executor
    .select({
      organizationMembershipId: organizationMembership.id,
      userId: organizationMembership.userId,
      firstName: profile.firstName,
      lastName: profile.lastName,
      roleName: resourceRole.name,
      createdAtExact: createdAtText(organizationMembership.createdAt),
    })
    .from(organizationMembership)
    .innerJoin(profile, eq(profile.id, organizationMembership.userId))
    .innerJoin(resourceRole, eq(resourceRole.id, organizationMembership.resourceRoleId))
    .innerJoin(organization, eq(organization.id, organizationMembership.organizationId))
    .where(
      and(
        eq(organizationMembership.organizationId, options.organizationId),
        isActiveMembership,
        notExists(alreadyIn),
        options.onlyTeachers
          ? or(
              inArray(organizationMembership.resourceRoleId, rolesThatTeach),
              eq(organization.ownerUserId, organizationMembership.userId),
            )
          : undefined,
        afterCursor(
          { createdAt: organizationMembership.createdAt, id: organizationMembership.id },
          options.after,
          "asc",
        ),
      ),
    )
    .orderBy(asc(organizationMembership.createdAt), asc(organizationMembership.id))
    .limit(options.limit + 1);
  return toPage(rows, options.limit, (row) => row.organizationMembershipId);
}

// People already in the class are skipped. Returns the rows added.
export async function insertClassroomMembers(
  executor: Executor,
  classroomId: string,
  role: ClassroomRole,
  organizationMembershipIds: string[],
) {
  if (organizationMembershipIds.length === 0) return [];
  return executor
    .insert(classroomMembership)
    .values(
      organizationMembershipIds.map((id) => ({ classroomId, role, organizationMembershipId: id })),
    )
    .onConflictDoNothing()
    .returning();
}

export async function removeClassroomMembership(executor: Executor, classroomMembershipId: string) {
  const removed = await executor
    .delete(classroomMembership)
    .where(eq(classroomMembership.id, classroomMembershipId))
    .returning({ id: classroomMembership.id });
  return removed.length > 0;
}

// Used when someone leaves or is removed from the organization.
export async function deleteClassroomMembershipsForMember(
  executor: Executor,
  organizationMembershipId: string,
) {
  await executor
    .delete(classroomMembership)
    .where(eq(classroomMembership.organizationMembershipId, organizationMembershipId));
}

// The class's gardens, by name. Not paged: a class uses a handful.
export async function listClassroomGardens(executor: Executor, classroomId: string) {
  return executor
    .select({
      id: garden.id,
      name: garden.name,
      description: garden.description,
      ownerUserId: garden.ownerUserId,
      organizationId: garden.organizationId,
      isPublic: garden.isPublic,
    })
    .from(classroomGarden)
    .innerJoin(garden, eq(garden.id, classroomGarden.gardenId))
    .where(eq(classroomGarden.classroomId, classroomId))
    .orderBy(asc(garden.name), asc(garden.id));
}

// Which of these gardens belong to the organization.
export async function findOrganizationGardenIds(
  executor: Executor,
  organizationId: string,
  gardenIds: string[],
) {
  if (gardenIds.length === 0) return [];
  const rows = await executor
    .select({ id: garden.id })
    .from(garden)
    .where(and(eq(garden.organizationId, organizationId), inArray(garden.id, gardenIds)));
  return rows.map((row) => row.id);
}

// Gardens already on the class are skipped.
export async function insertClassroomGardens(
  executor: Executor,
  classroomId: string,
  gardenIds: string[],
  addedByUserId: string,
) {
  if (gardenIds.length === 0) return;
  await executor
    .insert(classroomGarden)
    .values(gardenIds.map((gardenId) => ({ classroomId, gardenId, addedByUserId })))
    .onConflictDoNothing();
}

export async function removeClassroomGarden(
  executor: Executor,
  classroomId: string,
  gardenId: string,
) {
  const removed = await executor
    .delete(classroomGarden)
    .where(
      and(eq(classroomGarden.classroomId, classroomId), eq(classroomGarden.gardenId, gardenId)),
    )
    .returning({ gardenId: classroomGarden.gardenId });
  return removed.length > 0;
}

// The class's students whose organization membership is active, for counting who can't record in
// a garden.
export async function listActiveStudentUserIds(executor: Executor, classroomId: string) {
  const rows = await executor
    .select({ userId: organizationMembership.userId })
    .from(classroomMembership)
    .innerJoin(
      organizationMembership,
      eq(organizationMembership.id, classroomMembership.organizationMembershipId),
    )
    .where(
      and(
        eq(classroomMembership.classroomId, classroomId),
        eq(classroomMembership.role, "student"),
        isActiveMembership,
      ),
    );
  return rows.map((row) => row.userId);
}
