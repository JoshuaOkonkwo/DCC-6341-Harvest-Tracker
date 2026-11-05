// Runs a command against the local Supabase stack (`npm run db:local:start`), whatever the .env files
// say. Used by `npm run dev:local` here and `npm run start:local` in mobile/.
//
//   node with-local-supabase.mjs <command...>

import { execSync, spawn } from "node:child_process";
import { dirname } from "node:path";

let status;
try {
  status = JSON.parse(
    execSync("npx supabase status -o json", {
      cwd: dirname(import.meta.dirname),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }),
  );
} catch {
  console.error("Local Supabase isn't running. From backend/, run `npm run db:local:start`.");
  process.exit(1);
}

// The one thing this script must never do is point at the shared project.
for (const url of [status.DB_URL, status.API_URL]) {
  const { hostname } = new URL(url);
  if (hostname !== "127.0.0.1" && hostname !== "localhost") {
    console.error(`Refusing to run against a host that isn't local: ${hostname}`);
    process.exit(1);
  }
}

// Not the usual port, so this can run beside a normal `npm run dev`.
const API_PORT = "3001";

const env = {
  ...process.env,
  PORT: API_PORT,
  DATABASE_URL: status.DB_URL,
  SUPABASE_URL: status.API_URL,
  SUPABASE_SECRET_KEY: status.SECRET_KEY,
  EXPO_PUBLIC_SUPABASE_URL: status.API_URL,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY ?? status.ANON_KEY,
  EXPO_PUBLIC_API_URL: `http://127.0.0.1:${API_PORT}`,
};

const command = process.argv.slice(2).join(" ");
const child = spawn(command, { env, shell: true, stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 1));
