import { httpError } from "../lib/httpError.js";
import { PHOTO_BUCKET, classroomFolder, removePhotoFiles } from "../lib/photoStorage.js";
import {
  describeClassrooms,
  findClassroom,
  findClassroomMembership,
  findClassroomRole,
  findOrganizationGardenIds,
  insertClassroom,
  insertClassroomGardens,
  insertClassroomMembers,
  listActiveStudentUserIds,
  listClassroomCandidates,
  listClassroomGardens,
  listClassroomMembers,
  listClassrooms,
  removeClassroom,
  removeClassroomGarden,
  removeClassroomMembership,
  updateClassroom,
  type ClassroomChanges,
  type ClassroomRole,
  type ClassroomScope,
  type ClassroomSummary,
} from "../repositories/classroomRepository.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import type { PageCursor } from "../repositories/keysetPage.js";
import {
  findMembershipById,
  findOrganizationSettings,
  lockOrganization,
} from "../repositories/organizationMemberRepository.js";
import { getRoleCapabilityKeys } from "../repositories/resourceRoleRepository.js";
import {
  listStoredFilesInFolder,
  removeStoredFiles,
} from "../repositories/storedFileRepository.js";
import { capabilitiesOnGarden } from "./gardenAccess.js";
import { organizationAccessOf, requireCapability, type Caller } from "./organizationAccess.js";
import { requireRoomForClassroom } from "./limits.js";

// Classes in an educational organization. A class groups people (its educators and students) and
// the gardens it uses; it never changes anyone's access to a garden. See docs/api.md, Classrooms.

const CLASSROOM_NOT_FOUND = "Classroom not found.";

// What someone may do with a class, which the app uses to show or hide actions. The API checks
// each one itself.
export type ClassroomAction =
  | "edit"
  | "archive"
  | "delete"
  | "view_students"
  | "manage_students"
  | "manage_educators"
  | "manage_gardens"
  | "manage_activities";

type Classroom = NonNullable<Awaited<ReturnType<typeof findClassroom>>>;

type ClassroomContext = {
  classroom: Classroom;
  caller: Caller;
  role: ClassroomRole | undefined;
  actions: ClassroomAction[];
};

// Managers (manage_classrooms) run every class. A class's educators run their own class, but only
// while their role still lets them teach (teach_classes), so moving a teacher to Viewer takes
// effect at once.
function actionsFor(caller: Caller, role: ClassroomRole | undefined): ClassroomAction[] {
  const isManager = caller.capabilities.includes("manage_classrooms");
  const isEducator = role === "educator" && caller.capabilities.includes("teach_classes");
  const actions: ClassroomAction[] = [];
  if (isManager || isEducator) {
    actions.push("edit", "archive", "view_students", "manage_students", "manage_activities");
  }
  if (isManager) actions.push("delete", "manage_educators", "manage_gardens");
  return actions;
}

// Managers, anyone who can teach, and the class's own members can see a class. Students don't see
// archived classes. Everyone else is told it doesn't exist.
function canSee(context: Omit<ClassroomContext, "actions">) {
  const { caller, role, classroom } = context;
  if (caller.capabilities.includes("manage_classrooms")) return true;
  if (caller.capabilities.includes("teach_classes")) return true;
  if (role === "educator") return true;
  return role === "student" && classroom.status === "active";
}

export async function requireClassroom(tx: Executor, classroomId: string, userId: string) {
  const classroom = await findClassroom(tx, classroomId);
  if (!classroom) throw httpError(404, CLASSROOM_NOT_FOUND);
  const caller = await organizationAccessOf(tx, classroom.organizationId, userId);
  if (!caller) throw httpError(404, CLASSROOM_NOT_FOUND);
  const role = await findClassroomRole(tx, classroom.id, caller.membership.id);
  if (!canSee({ classroom, caller, role })) throw httpError(404, CLASSROOM_NOT_FOUND);
  return { classroom, caller, role, actions: actionsFor(caller, role) } satisfies ClassroomContext;
}

export function requireAction(context: ClassroomContext, action: ClassroomAction, denied: string) {
  if (!context.actions.includes(action)) throw httpError(403, denied);
}

async function describe(tx: Executor, context: ClassroomContext) {
  const summaries = await describeClassrooms(
    tx,
    [context.classroom.id],
    context.caller.membership.id,
  );
  const { classroom } = context;
  return {
    ...publicFields(classroom),
    ...summaryOf(summaries, classroom.id),
    actions: context.actions,
  };
}

// Every class asked about has a summary, but the map's type can't say so.
function summaryOf(
  summaries: Map<string, ClassroomSummary>,
  classroomId: string,
): ClassroomSummary {
  return summaries.get(classroomId) ?? { educators: [], studentCount: 0, myRole: null };
}

function publicFields(classroom: Classroom) {
  return {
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
}

export type NewClassroomInput = {
  name: string;
  sectionLabel?: string;
  description?: string;
  color?: string;
};

// Only educational organizations have classes. The creator becomes the class's first educator.
export async function createClassroom(
  userId: string,
  organizationId: string,
  input: NewClassroomInput,
) {
  return inTransaction(async (tx) => {
    const caller = await requireCapability(tx, {
      organizationId,
      userId,
      capability: "manage_classrooms",
      denied: "Only Managers can create classes.",
    });
    const settings = await findOrganizationSettings(tx, organizationId);
    if (settings?.organizationType !== "educational") {
      throw httpError(409, "Only educational organizations have classes.");
    }
    await requireRoomForClassroom(tx, organizationId);
    const created = await insertClassroom(tx, {
      ...input,
      organizationId,
      createdByUserId: userId,
    });
    await insertClassroomMembers(tx, created.id, "educator", [caller.membership.id]);
    return describe(tx, {
      classroom: created,
      caller,
      role: "educator",
      actions: actionsFor(caller, "educator"),
    });
  });
}

export async function listOrganizationClassrooms(
  userId: string,
  organizationId: string,
  page: { scope: ClassroomScope; limit: number; after?: PageCursor },
) {
  return inTransaction(async (tx) => {
    const caller = await organizationAccessOf(tx, organizationId, userId);
    if (!caller) throw httpError(404, "Organization not found.");
    if (page.scope !== "mine" && !caller.capabilities.includes("teach_classes")) {
      throw httpError(403, "Only people who can teach see every class.");
    }
    const { items, next } = await listClassrooms(tx, {
      organizationId,
      organizationMembershipId: caller.membership.id,
      scope: page.scope,
      limit: page.limit,
      after: page.after,
    });
    const summaries = await describeClassrooms(
      tx,
      items.map((item) => item.id),
      caller.membership.id,
    );
    return { items: items.map((item) => ({ ...item, ...summaryOf(summaries, item.id) })), next };
  });
}

export async function getClassroom(userId: string, classroomId: string) {
  return inTransaction(async (tx) => describe(tx, await requireClassroom(tx, classroomId, userId)));
}

export async function changeClassroom(
  userId: string,
  classroomId: string,
  changes: ClassroomChanges,
) {
  return inTransaction(async (tx) => {
    const context = await requireClassroom(tx, classroomId, userId);
    requireAction(context, "edit", "Only this class's educators and Managers can change it.");
    const updated = await updateClassroom(tx, classroomId, changes);
    if (!updated) throw httpError(404, CLASSROOM_NOT_FOUND);
    return describe(tx, { ...context, classroom: updated });
  });
}

// Its activities and students' work go with it, and so do the files students attached to their
// work, which live under the class in Storage.
export async function deleteClassroom(userId: string, classroomId: string) {
  const files = await inTransaction(async (tx) => {
    const context = await requireClassroom(tx, classroomId, userId);
    requireAction(context, "delete", "Only Managers can delete a class.");
    const found = await listStoredFilesInFolder(tx, classroomFolder(classroomId), PHOTO_BUCKET);
    await removeClassroom(tx, classroomId);
    await removeStoredFiles(
      tx,
      found.map((file) => file.id),
    );
    return found;
  });
  await removePhotoFiles(files.map((file) => file.storageObjectKey));
}

type MemberPage = { role: ClassroomRole; limit: number; after?: PageCursor };

// Anyone who can see the class can see its educators. Its students are only shown to its
// educators and Managers.
export async function listMembersOfClassroom(
  userId: string,
  classroomId: string,
  page: MemberPage,
) {
  return inTransaction(async (tx) => {
    const context = await requireClassroom(tx, classroomId, userId);
    if (page.role === "student") {
      requireAction(
        context,
        "view_students",
        "Only this class's educators and Managers can see its students.",
      );
    }
    return listClassroomMembers(tx, { classroomId, ...page });
  });
}

const ADD_DENIED: Record<ClassroomRole, [ClassroomAction, string]> = {
  student: ["manage_students", "Only this class's educators and Managers can add students."],
  educator: ["manage_educators", "Only Managers can choose a class's educators."],
};

// Members of the organization who could be added to the class in this role.
export async function listClassroomCandidatesFor(
  userId: string,
  classroomId: string,
  page: MemberPage,
) {
  return inTransaction(async (tx) => {
    const context = await requireClassroom(tx, classroomId, userId);
    requireAction(context, ...ADD_DENIED[page.role]);
    return listClassroomCandidates(tx, {
      organizationId: context.classroom.organizationId,
      classroomId,
      onlyTeachers: page.role === "educator",
      limit: page.limit,
      after: page.after,
    });
  });
}

// Adds active members of the class's organization. People already in the class are skipped.
// Educators must be able to teach. The organization is locked, so nobody is added while being
// removed from it.
export async function addClassroomMembers(
  userId: string,
  classroomId: string,
  input: { role: ClassroomRole; organizationMembershipIds: string[] },
) {
  return inTransaction(async (tx) => {
    const before = await requireClassroom(tx, classroomId, userId);
    requireAction(before, ...ADD_DENIED[input.role]);
    const locked = await lockOrganization(tx, before.classroom.organizationId);
    if (!locked) throw httpError(404, CLASSROOM_NOT_FOUND);
    // Checked again now the organization is locked, in case the caller's role just changed.
    const context = await requireClassroom(tx, classroomId, userId);
    requireAction(context, ...ADD_DENIED[input.role]);

    const ids = [...new Set(input.organizationMembershipIds)];
    for (const id of ids) {
      const member = await findMembershipById(tx, locked.id, id);
      if (!member || member.status !== "active") throw httpError(404, "Member not found.");
      if (input.role === "educator" && member.userId !== locked.ownerUserId) {
        const keys = await getRoleCapabilityKeys(tx, member.roleId);
        if (!keys.includes("teach_classes")) {
          throw httpError(400, "Only Managers and Contributors can be educators.");
        }
      }
    }
    const added = await insertClassroomMembers(tx, classroomId, input.role, ids);
    return { added: added.length };
  });
}

export async function removeClassroomMember(userId: string, classroomMembershipId: string) {
  return inTransaction(async (tx) => {
    const target = await findClassroomMembership(tx, classroomMembershipId);
    if (!target) throw httpError(404, "Class member not found.");
    const context = await requireClassroom(tx, target.classroomId, userId).catch(() => {
      throw httpError(404, "Class member not found.");
    });
    if (target.role === "student") {
      requireAction(
        context,
        "manage_students",
        "Only this class's educators and Managers can remove students.",
      );
    } else {
      requireAction(context, "manage_educators", "Only Managers can remove a class's educators.");
    }
    await removeClassroomMembership(tx, classroomMembershipId);
  });
}

// The class's gardens that the caller can see. Its educators and Managers also learn how many of
// its students can't record observations in each one, because classes don't give access.
export async function listGardensOfClassroom(userId: string, classroomId: string) {
  return inTransaction(async (tx) => {
    const context = await requireClassroom(tx, classroomId, userId);
    const gardens = await listClassroomGardens(tx, classroomId);
    const seesStudents = context.actions.includes("view_students");
    const students = seesStudents ? await listActiveStudentUserIds(tx, classroomId) : [];

    const items = [];
    for (const garden of gardens) {
      const capabilities = await capabilitiesOnGarden(tx, garden, userId);
      if (!capabilities.includes("view")) continue;
      const item = { id: garden.id, name: garden.name, description: garden.description };
      if (!seesStudents) {
        items.push(item);
        continue;
      }
      let studentsWhoCantRecord = 0;
      for (const studentId of students) {
        const theirs = await capabilitiesOnGarden(tx, garden, studentId);
        if (!theirs.includes("add_observation")) studentsWhoCantRecord += 1;
      }
      items.push({ ...item, studentsWhoCantRecord });
    }
    return items;
  });
}

// Only gardens of the class's organization can be added. Ones already on the class are skipped.
export async function addClassroomGardens(
  userId: string,
  classroomId: string,
  gardenIds: string[],
) {
  return inTransaction(async (tx) => {
    const context = await requireClassroom(tx, classroomId, userId);
    requireAction(context, "manage_gardens", "Only Managers can choose a class's gardens.");
    const ids = [...new Set(gardenIds)];
    const found = await findOrganizationGardenIds(tx, context.classroom.organizationId, ids);
    if (found.length !== ids.length) throw httpError(404, "Garden not found.");
    await insertClassroomGardens(tx, classroomId, ids, userId);
  });
}

export async function takeGardenOffClassroom(
  userId: string,
  classroomId: string,
  gardenId: string,
) {
  return inTransaction(async (tx) => {
    const context = await requireClassroom(tx, classroomId, userId);
    requireAction(context, "manage_gardens", "Only Managers can choose a class's gardens.");
    if (!(await removeClassroomGarden(tx, classroomId, gardenId))) {
      throw httpError(404, "Garden not found.");
    }
  });
}
