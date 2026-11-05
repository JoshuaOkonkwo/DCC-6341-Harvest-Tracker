import { db } from "../db/index.js";
import { httpError } from "../lib/httpError.js";
import { countAttempt, uncountAttempt } from "../repositories/rateLimitRepository.js";

export type FailedAttemptLimit = {
  action: string;
  maxFailures: number;
  windowSeconds: number;
  // Which errors use up a try. Anything else, and success, gives the try back.
  isFailure: (error: unknown) => boolean;
};

// Limits how often one account can fail at something open to guessing. The limit is kept in the
// database, so it holds however many copies of the API are running. The try is counted before the
// work starts, so requests sent all at once can't get past the limit, and it is counted outside
// `work`'s own transaction, which a failure rolls back.
export async function limitFailedAttempts<T>(
  userId: string,
  limit: FailedAttemptLimit,
  work: () => Promise<T>,
) {
  const attempts = await countAttempt(db, userId, limit.action, limit.windowSeconds);
  if (attempts > limit.maxFailures) {
    throw httpError(429, "Too many tries. Wait a minute and try again.");
  }

  try {
    const result = await work();
    await uncountAttempt(db, userId, limit.action);
    return result;
  } catch (error) {
    if (!limit.isFailure(error)) await uncountAttempt(db, userId, limit.action);
    throw error;
  }
}
