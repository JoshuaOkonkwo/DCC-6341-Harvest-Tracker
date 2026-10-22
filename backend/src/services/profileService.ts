import {
  createProfileIfMissing,
} from "../repositories/profileRepository.js";

export async function initializeProfile(
  userId: string,
  firstName: string,
  lastName: string
) {
  return createProfileIfMissing(
    userId,
    firstName,
    lastName
  );
}