import { and, count, eq, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import {
  classroom,
  classroomActivity,
  garden,
  gardenBed,
  growthObservation,
  harvest,
  organization,
  organizationMembership,
  planting,
  profile,
} from "../db/schema/index.js";
import type { Executor } from "./executor.js";

// Counts and locks for the limits in lib/limits.ts. A caller locks the row that owns what's being
// counted, then counts, so two requests at once can't both take the last place. "no key update"
// makes such callers wait for each other without blocking unrelated inserts that only reference the
// row (see lockOrganization).

async function countRows(executor: Executor, table: PgTable, where: SQL | undefined) {
  const [row] = await executor.select({ value: count() }).from(table).where(where);
  return row?.value ?? 0;
}

export async function lockProfile(executor: Executor, userId: string) {
  await executor
    .select({ id: profile.id })
    .from(profile)
    .where(eq(profile.id, userId))
    .for("no key update");
}

export async function lockGardenForLimit(executor: Executor, gardenId: string) {
  await executor
    .select({ id: garden.id })
    .from(garden)
    .where(eq(garden.id, gardenId))
    .for("no key update");
}

export async function lockGardenBedForLimit(executor: Executor, bedId: string) {
  await executor
    .select({ id: gardenBed.id })
    .from(gardenBed)
    .where(eq(gardenBed.id, bedId))
    .for("no key update");
}

export async function lockClassroomForLimit(executor: Executor, classroomId: string) {
  await executor
    .select({ id: classroom.id })
    .from(classroom)
    .where(eq(classroom.id, classroomId))
    .for("no key update");
}

export const countOwnedOrganizations = (executor: Executor, userId: string) =>
  countRows(executor, organization, eq(organization.ownerUserId, userId));

export const countActiveMemberships = (executor: Executor, userId: string) =>
  countRows(
    executor,
    organizationMembership,
    and(eq(organizationMembership.userId, userId), eq(organizationMembership.status, "active")),
  );

export const countOrganizationGardens = (executor: Executor, organizationId: string) =>
  countRows(executor, garden, eq(garden.organizationId, organizationId));

export const countPersonalGardens = (executor: Executor, userId: string) =>
  countRows(executor, garden, eq(garden.ownerUserId, userId));

export const countBedsOfGarden = (executor: Executor, gardenId: string) =>
  countRows(executor, gardenBed, eq(gardenBed.gardenId, gardenId));

export const countPlantingsOfBed = (executor: Executor, bedId: string) =>
  countRows(executor, planting, eq(planting.gardenBedId, bedId));

export const countObservationsOfPlanting = (executor: Executor, plantingId: string) =>
  countRows(executor, growthObservation, eq(growthObservation.plantingId, plantingId));

export const countHarvestsOfPlanting = (executor: Executor, plantingId: string) =>
  countRows(executor, harvest, eq(harvest.plantingId, plantingId));

export const countClassroomsOfOrganization = (executor: Executor, organizationId: string) =>
  countRows(executor, classroom, eq(classroom.organizationId, organizationId));

export const countActivitiesOfClassroom = (executor: Executor, classroomId: string) =>
  countRows(executor, classroomActivity, eq(classroomActivity.classroomId, classroomId));
