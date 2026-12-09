import { httpError } from "../lib/httpError.js";
import { LIMITS, LIMIT_MESSAGES } from "../lib/limits.js";
import type { Executor } from "../repositories/executor.js";
import {
  countActiveMemberships,
  countActivitiesOfClassroom,
  countBedsOfGarden,
  countClassroomsOfOrganization,
  countHarvestsOfPlanting,
  countObservationsOfPlanting,
  countOrganizationGardens,
  countOwnedOrganizations,
  countPersonalGardens,
  countPlantingsOfBed,
  lockClassroomForLimit,
  lockGardenBedForLimit,
  lockGardenForLimit,
  lockProfile,
} from "../repositories/limitRepository.js";
import { lockOrganization } from "../repositories/organizationMemberRepository.js";
import { lockPlanting } from "../repositories/plantingRepository.js";

// Each check locks the row that owns what's counted, counts, and refuses with 409 when there's no
// room. Call them inside the transaction that then creates the thing. Locks are taken organization
// first, then a person's profile, so two checks never wait on each other in opposite orders.

async function requireBelow(count: Promise<number>, limit: number, message: string) {
  if ((await count) >= limit) throw httpError(409, message);
}

// Before someone becomes an organization's owner, by creating it or having it handed to them.
export async function requireRoomToOwnOrganization(
  tx: Executor,
  userId: string,
  message: string = LIMIT_MESSAGES.ownedOrganizations,
) {
  await lockProfile(tx, userId);
  await requireBelow(
    countOwnedOrganizations(tx, userId),
    LIMITS.ownedOrganizationsPerPerson,
    message,
  );
}

// Before someone becomes an active member: creating, joining, or being reinstated.
export async function requireRoomToJoinOrganization(
  tx: Executor,
  userId: string,
  message: string = LIMIT_MESSAGES.organizations,
) {
  await lockProfile(tx, userId);
  await requireBelow(countActiveMemberships(tx, userId), LIMITS.organizationsPerPerson, message);
}

export async function requireRoomForGarden(
  tx: Executor,
  owner: { organizationId: string } | { userId: string },
) {
  if ("organizationId" in owner) {
    await lockOrganization(tx, owner.organizationId);
    await requireBelow(
      countOrganizationGardens(tx, owner.organizationId),
      LIMITS.gardensPerOwner,
      LIMIT_MESSAGES.organizationGardens,
    );
  } else {
    await lockProfile(tx, owner.userId);
    await requireBelow(
      countPersonalGardens(tx, owner.userId),
      LIMITS.gardensPerOwner,
      LIMIT_MESSAGES.personalGardens,
    );
  }
}

export async function requireRoomForBed(tx: Executor, gardenId: string) {
  await lockGardenForLimit(tx, gardenId);
  await requireBelow(countBedsOfGarden(tx, gardenId), LIMITS.bedsPerGarden, LIMIT_MESSAGES.beds);
}

export async function requireRoomForPlanting(tx: Executor, bedId: string) {
  await lockGardenBedForLimit(tx, bedId);
  await requireBelow(
    countPlantingsOfBed(tx, bedId),
    LIMITS.plantingsPerBed,
    LIMIT_MESSAGES.plantings,
  );
}

export async function requireRoomForObservation(tx: Executor, plantingId: string) {
  await lockPlanting(tx, plantingId);
  await requireBelow(
    countObservationsOfPlanting(tx, plantingId),
    LIMITS.recordsPerPlanting,
    LIMIT_MESSAGES.observations,
  );
}

// The caller has already locked the planting (see lockHarvestPlantings).
export async function requireRoomForHarvest(tx: Executor, plantingId: string) {
  await requireBelow(
    countHarvestsOfPlanting(tx, plantingId),
    LIMITS.recordsPerPlanting,
    LIMIT_MESSAGES.harvests,
  );
}

export async function requireRoomForClassroom(tx: Executor, organizationId: string) {
  await lockOrganization(tx, organizationId);
  await requireBelow(
    countClassroomsOfOrganization(tx, organizationId),
    LIMITS.classroomsPerOrganization,
    LIMIT_MESSAGES.classrooms,
  );
}

export async function requireRoomForActivity(tx: Executor, classroomId: string) {
  await lockClassroomForLimit(tx, classroomId);
  await requireBelow(
    countActivitiesOfClassroom(tx, classroomId),
    LIMITS.activitiesPerClassroom,
    LIMIT_MESSAGES.activities,
  );
}
