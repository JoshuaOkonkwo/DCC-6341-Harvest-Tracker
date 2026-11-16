import { db } from "../db/index.js";

// Either the database or a transaction on it. Repository functions take one so a service can run
// several of them in a single transaction.
export type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

// Services call this instead of importing the database, so they never touch Drizzle directly.
export function inTransaction<T>(
  work: (tx: Executor) => Promise<T>,
  options?: Parameters<typeof db.transaction>[1],
) {
  return db.transaction(work, options);
}
