import { configDefaults, defineConfig } from "vitest/config";

// `npm test`: fast tests with no database or network. Database tests (*.db.test.ts) run
// separately with `npm run test:db` (see vitest.db.config.ts).
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, "**/*.db.test.ts"],
  },
});
