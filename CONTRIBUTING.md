# Contributing

How we work on Harvest Tracker. For setup, see the [README](README.md).

## Workflow

1. **Pick up a ticket in Jira** (project key `D6HT`) and move it to In Progress.
2. **Branch off the latest `main`:**
   ```bash
   git switch main
   git pull
   git switch -c feat/D6HT-12-login-screen
   ```
3. **Commit as you go** using [Conventional Commits](#commit-messages).
4. **Run the checks locally** before pushing (see [Before you push](#before-you-push)).
5. **Push and open a pull request** into `main`. Fill in the description and link the ticket.
6. **Get one approval and green CI**, resolve all review comments, then merge.
7. Move the ticket to Done and delete the branch.

**One branch per ticket by default.** Small, focused PRs are faster to review and easier to revert. Closely related tickets (e.g. a story's backend and database tasks that can't be tested apart) can share a branch — see [Branch names](#branch-names). The goal is one PR = one reviewable unit of work.

## Branch names

```
<type>/D6HT-<ticket>-<short-description>
```

| Example | |
| --- | --- |
| `feat/D6HT-12-login-screen` | new feature |
| `fix/D6HT-31-harvest-unit-validation` | bug fix |
| `chore/D6HT-5-setup-drizzle` | setup / maintenance |
| `docs/D6HT-8-api-spec` | documentation |

Use the same types as commit messages, lowercase, words separated by hyphens. Including the Jira key links the branch, its commits, and its PR to the ticket automatically (via the GitHub for Atlassian app).

**Several tickets on one branch:** if they belong to the same story, use the **story's key**; otherwise use the main ticket's key. Put every other key in the PR title and commit messages so they link too.

```
branch:    feat/D6HT-20-organization-creation    (story D6HT-20, tasks D6HT-21 and D6HT-22)
PR title:  feat(backend): add organization creation (D6HT-21, D6HT-22)
```

**Small chores with no ticket** (typo fixes, CI tweaks) can skip the key: `chore/update-readme`.

## Commit messages

We follow [Conventional Commits](https://www.conventionalcommits.org):

```
<type>(<optional scope>): <short description>
```

```
feat(mobile): add login screen
fix(backend): reject expired invite codes
docs: add data model spec
```

| Type | Use for |
| --- | --- |
| `feat` | a new feature |
| `fix` | a bug fix |
| `docs` | documentation only |
| `style` | formatting, no code change |
| `refactor` | code change that isn't a fix or feature |
| `perf` | performance improvement |
| `test` | adding or fixing tests |
| `build` | dependencies, build config, tsconfig |
| `ci` | GitHub Actions / CI config |
| `chore` | other maintenance |
| `revert` | reverting a previous commit |

**Scopes:** `mobile`, `backend`, or leave it off when a change spans the repo.

**Rules:** imperative mood ("add", not "added"), lowercase, no trailing period, keep the first line under ~72 characters. Mark breaking changes with `!` (e.g. `feat(backend)!: change auth header`) and explain in the body.

### Pull request titles

Write PR titles as Conventional Commits and include the ticket key, so they read consistently and link to Jira:

```
feat(mobile): add login screen (D6HT-12)
```

## Before you push

Run the checks for the app(s) you changed — CI runs the same ones and will block the merge if they fail.

**Backend**

```bash
cd backend
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npm run test:db   # with local Supabase running; see the README
```

**Mobile**

```bash
cd mobile
npm run format:check
npm run lint
npm run typecheck
npm test
```

## Branch protection on `main`

`main` is protected by a GitHub ruleset:

- No direct pushes — every change goes through a pull request.
- At least **1 approving review** from another team member.
- All review conversations must be resolved.
- CI (`backend`, `backend-db`, and `mobile` jobs) must pass.
- The branch must be up to date with `main` before merging, so CI has run against the code that will actually land.
- No force pushes and no deleting `main`.

Never rewrite history on a shared branch. If you need to update your branch with `main`, merging `main` in is always safe; rebasing is fine only on branches nobody else has pulled.

## Code conventions

### General

- TypeScript `strict` everywhere. Avoid `any`; prefer types inferred from schemas (e.g. `zod`).
- Formatting is handled by Prettier — don't hand-format or argue style in review.
- Don't mix unrelated changes (refactors, formatting, dependency bumps) into a feature PR.

### Backend

- ES modules: relative imports end in `.js` (e.g. `import app from "./app.js"`), even in `.ts` files.
- `src/app.ts` builds the Express app; `src/server.ts` only starts it. Tests import `app` directly.
- Keep route files thin; put shared middleware in `src/middleware/`.
- Every `/api/v1` route requires a valid access token by default (`requireAuth` in `app.ts`), and handlers get the caller from `req.user`. A public route must be registered before `requireAuth` on purpose and listed in [docs/api.md](docs/api.md).
- Tests live in `tests/`, mirroring `src/` (e.g. `src/routes/health.ts` → `tests/routes/health.test.ts`).
- Tests that need a real database are named `*.db.test.ts` and run with `npm run test:db` against local Supabase. `npm test` skips them and stays database-free.
- TypeScript is pinned to `~6.0` because `typescript-eslint` doesn't support TypeScript 7 yet. Don't upgrade it until it does.

### Database changes

Tables are defined in `backend/src/db/schema/` (one file per area, re-exported from `index.ts`) and follow [docs/data-model.md](docs/data-model.md). Migrations live in `backend/drizzle/` and are committed.

1. Edit or add a schema file.
2. Run `npm run db:generate -- --name=<short-description>` to create a migration.
3. Read the generated SQL before committing it.
4. Run `npm run test:db`, which applies it to the local database first.
5. Commit the schema change and the migration together. After the PR merges and CI passes on `main`, the `migrate` job applies it to the shared database.

- For SQL Drizzle can't generate (e.g. Storage buckets), use `npm run db:generate -- --custom --name=<short-description>` and write the SQL by hand.
- Never edit a migration that's already merged — add a new one instead.
- Never use `drizzle-kit push` against the shared database; it skips migration files.
- Enable RLS on every new table (`.enableRLS()`).
- Never run `npm run db:migrate` against the shared database by hand — CI does it after merge, so unmerged migrations never reach it.

#### Migration conflicts

Migrations are numbered, so two branches that each add one both get the same number and conflict in `drizzle/meta/_journal.json` and the snapshot. Don't hand-merge those files — the snapshot chain breaks and later migrations come out wrong. Whoever merges second regenerates:

1. Delete your migration's `.sql` file and its `meta/` snapshot. For a custom migration, copy your SQL somewhere first.
2. Run `git fetch`, then restore the journal from `main`: `git checkout origin/main -- backend/drizzle/meta/_journal.json`.
3. Commit those changes, then merge `origin/main` into your branch.
4. Run `npm run db:generate` again (with `--custom` for a custom migration, then paste your SQL back). It gets the next number and is diffed against the latest schema.
5. Run `npm run db:local:reset`, then `npm run test:db`, since your local database applied the old numbering.

To make conflicts rarer, generate the migration just before opening the PR, keep schema PRs small, and tell the team when you're adding one.

### Mobile

- Screens live in `mobile/src/app/` (Expo Router file-based routing). Components, hooks, and utilities go outside `src/app/`.
- Add dependencies with `npx expo install <package>` so versions match the Expo SDK.
- Never create or edit `ios/` or `android/` by hand — they're generated. Configure native behavior in `app.json`.

## Dependencies

- Discuss new dependencies in the PR description — say what it's for and why an existing one doesn't work.
- Commit `package-lock.json` changes alongside `package.json`. Never hand-edit lockfiles.
- Use `npm ci` in CI and when you want an exact reproduction of the lockfile.

## Secrets and environment variables

- Never commit `.env` files. Update the matching `.env.example` when you add a variable.
- `EXPO_PUBLIC_*` variables are bundled into the app and **public**. Only public values belong there: the Supabase URL and **publishable** key, and the API's base URL.
- The Supabase **secret / service-role key** bypasses Row Level Security. It lives only in `backend/.env` and deployed backend config — never in the mobile app or the repo.
- Deployed secrets live in two places:
  - **Render** (the backend service's environment): `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`.
  - **GitHub → Settings → Environments → `production`**: `DATABASE_URL`, used by CI's `migrate` job. The environment is limited to `main`, so pull request workflows can't read it — never move it to a plain repository secret.
- If a secret is ever committed, rotate it in its dashboard immediately. Deleting it from the repo isn't enough — it stays in git history.

## Using AI coding agents

AI agents (Claude Code, Codex, Cursor, etc.) read [AGENTS.md](AGENTS.md). You're responsible for anything an agent writes: review its changes like a teammate's PR before committing.
