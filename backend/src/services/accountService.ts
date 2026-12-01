import { isCurrentPassword, softDeleteLogin } from "../lib/authAccount.js";
import { httpError } from "../lib/httpError.js";
import { removePhotoFiles } from "../lib/photoStorage.js";
import { inTransaction, type Executor } from "../repositories/executor.js";
import { listPersonalGardenIds } from "../repositories/gardenRepository.js";
import {
  listMembershipsOfUser,
  lockOrganization,
} from "../repositories/organizationMemberRepository.js";
import { listOrganizationsOwnedBy } from "../repositories/organizationRepository.js";
import { anonymizeProfile } from "../repositories/profileRepository.js";
import { removeGardenRecords } from "./gardenService.js";
import { endMembership } from "./organizationMemberService.js";
import { limitFailedAttempts } from "./rateLimit.js";

const WRONG_PASSWORD = "That password isn't right.";

// Deletes the caller's account, once they have typed their password again. Nothing is hard-deleted
// that others depend on: the profile stays as "Deleted user", so what they recorded in organization
// gardens stays, credited to that name. Their personal gardens go, with everything in them. Their
// memberships end as leaving does. Someone who owns an organization must hand it over first.
export async function deleteAccount(userId: string, password: string) {
  // Checked before the password too, so an owner learns what to do without typing it for nothing.
  await inTransaction((tx) => requireNoOwnedOrganizations(tx, userId));

  await limitFailedAttempts(
    userId,
    {
      action: "delete_account",
      maxFailures: 5,
      windowSeconds: 15 * 60,
      isFailure: (error) => error instanceof Error && error.message === WRONG_PASSWORD,
    },
    async () => {
      if (!(await isCurrentPassword(userId, password))) throw httpError(403, WRONG_PASSWORD);
    },
  );

  await inTransaction(async (tx) => {
    const memberships = await listMembershipsOfUser(tx, userId);
    // Locked in a fixed order (by organization), as transferring ownership locks them too, so no one
    // can hand them an organization while this runs.
    for (const membership of memberships) await lockOrganization(tx, membership.organizationId);
    await requireNoOwnedOrganizations(tx, userId);

    for (const membership of memberships) {
      await endMembership(tx, membership.organizationId, membership.id);
    }

    const objectKeys: string[] = [];
    for (const gardenId of await listPersonalGardenIds(tx, userId)) {
      objectKeys.push(...(await removeGardenRecords(tx, gardenId)));
    }

    if (!(await anonymizeProfile(tx, userId))) throw httpError(404, "Profile not found.");

    // Storage and Auth are outside the database, so they go last: if either fails, the transaction
    // undoes the rest and the delete can be tried again. Files already removed stay removed, which a
    // second try doesn't mind.
    await removePhotoFiles(objectKeys);
    await softDeleteLogin(userId);
  });
}

async function requireNoOwnedOrganizations(executor: Executor, userId: string) {
  const owned = await listOrganizationsOwnedBy(executor, userId);
  if (owned.length === 0) return;
  throw httpError(
    409,
    `Transfer ownership of ${listNames(owned.map((org) => org.name))} before deleting your account.`,
  );
}

// "A", "A and B", "A, B, and C".
function listNames(names: string[]) {
  if (names.length <= 2) return names.join(" and ");
  return `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}`;
}
