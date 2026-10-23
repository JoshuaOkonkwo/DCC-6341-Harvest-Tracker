import { configDefaults, defineConfig } from "vitest/config";

// `npm test`: fast tests with no database or network. Database tests (*.db.test.ts) run
// separately with `npm run test:db` (see vitest.db.config.ts).
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, "**/*.db.test.ts"],
    // Placeholder values so src/config.ts passes validation when tests import the app.
    // They never connect anywhere: the postgres client only connects when a query runs.
    env: {
      DATABASE_URL: "postgresql://test:test@localhost:5432/test",
      SUPABASE_URL: "http://localhost:54321",
      SUPABASE_SECRET_KEY: "test-secret-key",
      SUPABASE_PUBLISHABLE_KEY: "test-public-key",
    },
  },
});
