import { createProfileIfMissing, findProfileById } from "../repositories/profileRepository.js";

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

export async function getProfile(userId: string) {
  const profile = await findProfileById(userId);
  if (!profile) {
    throw httpError(404, "Profile not found.");
  }
  return profile;
}

export async function initializeProfile(userId: string, firstName: string, lastName: string) {
  return createProfileIfMissing(userId, firstName, lastName);
}
