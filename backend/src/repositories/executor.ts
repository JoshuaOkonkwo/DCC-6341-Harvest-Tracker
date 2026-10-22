import type { db } from "../db/index.js";

// Either the database or a transaction on it. Repository functions take one so a service can run
// several of them in a single transaction.
export type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];
