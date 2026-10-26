import { execSync } from "node:child_process";
import { defineConfig } from "vitest/config";

// `npm run test:db`: tests against the local Supabase stack (`npm run db:local:start`), never the
// shared project. Connection details come from `supabase status`, not from .env.
function localSupabaseEnv() {
  let status: Record<string, string>;
  try {
    status = JSON.parse(
      execSync("npx supabase status -o json", {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }),
    );
  } catch {
    throw new Error("Local Supabase isn't running. Start it with `npm run db:local:start`.");
  }

  const env = {
    DATABASE_URL: status.DB_URL,
    SUPABASE_URL: status.API_URL,
    SUPABASE_SECRET_KEY: status.SECRET_KEY,
    // Test-only: lets tests sign in the way the mobile app does. Not part of the app's config.
    SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY ?? status.ANON_KEY,
  };

  for (const url of [env.DATABASE_URL, env.SUPABASE_URL]) {
    const { hostname } = new URL(url);
    if (hostname !== "127.0.0.1" && hostname !== "localhost") {
      throw new Error(`Refusing to run database tests against non-local host: ${hostname}`);
    }
  }

  return env;
}

const env = localSupabaseEnv();

// Override anything from the shell so tests can't reach the shared database. Setting
// process.env here also covers the global setup, which runs in this process.
Object.assign(process.env, env);

export default defineConfig({
  test: {
    include: ["tests/**/*.db.test.ts"],
    env,
    globalSetup: ["tests/setup/migrateLocalDb.ts"],
    // Test files share one database, so run them one at a time.
    fileParallelism: false,
  },
});
