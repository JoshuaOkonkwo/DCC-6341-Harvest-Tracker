import { defineConfig } from "drizzle-kit";

// drizzle-kit doesn't get the --env-file flag, so load .env here. It's optional because
// `db:generate` doesn't connect to the database (e.g. in CI).
try {
  process.loadEnvFile();
} catch {
  // no .env file
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  casing: "snake_case",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "",
  },
});
