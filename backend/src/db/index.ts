import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { config } from "../config.js";
import * as schema from "./schema/index.js";

// prepare: false is required by Supabase's transaction pooler and harmless with the session pooler.
const client = postgres(config.DATABASE_URL, { prepare: false });

export const db = drizzle({ client, schema, casing: "snake_case" });
