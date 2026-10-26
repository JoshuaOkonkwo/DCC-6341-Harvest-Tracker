# AGENTS.md

Instructions for AI coding agents working in this repository.

Harvest Tracker is a mobile app for tracking gardens, plantings, growth, and harvests, with organizations and educational classrooms. It's a monorepo with two independent apps:

- `mobile/` — Expo / React Native + TypeScript app (Expo Router)
- `backend/` — Node.js + Express 5 + TypeScript API (ESM)

Supabase provides auth, PostgreSQL, and storage. See [README.md](README.md) for setup and [CONTRIBUTING.md](CONTRIBUTING.md) for team conventions (branches, Conventional Commits, PRs, code style) — follow them.

## Project Specifications & Architecture

- Authoritative project specifications live in Markdown design documents under `/docs` (index: `docs/README.md`).
- Architectural constraints are in `docs/architecture.md`; the API contract (routes, responses, errors, auth, code layering) is in `docs/api.md`. The ones most often violated:
  - Authorization is enforced in the API, never only in the mobile app.
  - All application data goes through the API — the mobile app doesn't query the database or Storage directly, except through signed URLs the API issues.
- Before making changes that could affect system behavior, architecture, data flow, interfaces, or major implementation decisions, read the relevant documents in `/docs` first.
- When code and documentation appear to conflict, do not silently choose one. Surface the conflict to the user and ask how they want to proceed.
- If your change alters something a doc describes (e.g. adds or changes an endpoint), update that doc in the same change, or tell the user it needs updating.

## Approach to Nontrivial Tasks

- Do not immediately implement nontrivial tasks.
- First, understand the relevant existing code and project documentation.
- Then propose one or more reasonable implementation approaches, including important tradeoffs when applicable.
- Ask the user which approach they prefer, or how they want to proceed, before making the implementation.
- Small, obvious, low-risk changes may be implemented directly when the intent is clear.

## Requirements & Clarification

- If requirements are unclear, incomplete, ambiguous, or could reasonably be interpreted in multiple ways, ask the user for clarification before implementing.
- Ask as many focused questions as necessary to understand the intended behavior, constraints, and scope.
- Do not make significant product, architecture, data-model, or UX assumptions on the user's behalf when the requirements do not specify them.

## Guardrails

### Git

- **Never commit, push, create branches, or open pull requests unless the user explicitly asks.** Leave changes uncommitted for the user to review. Discussing how to structure a commit is not a request to make one.
- When asked to commit, follow Conventional Commits as described in CONTRIBUTING.md.
- Never force-push, rewrite history, or run destructive git commands (`reset --hard`, `clean -f`, `checkout -- .`, branch deletion) without explicit permission.
- Never commit directly to `main`.

### Secrets

- Never read, print, or commit `.env` files or their values. Use `.env.example` to learn which variables exist.
- Never put secret keys (e.g. the Supabase secret / service-role key) in `mobile/` — anything there ships to users. Secrets belong only in `backend/`.
- If you add an environment variable, add it to the matching `.env.example` with an empty or placeholder value.

### Dependencies

- Do not add, remove, or upgrade dependencies without asking first. Explain what the package is for and why.
- In `mobile/`, add packages with `npx expo install <package>`, never `npm install <package>`.
- Never hand-edit `package-lock.json`.

### Scope

- Keep changes focused on the task. Don't reformat, rename, or refactor unrelated code.
- Ask before deleting files or making changes that touch many files.
- Don't edit generated files (`dist/`, `mobile/ios/`, `mobile/android/`, `expo-env.d.ts`).

## Testing & Verification

- As automated tests are added to the project, use the relevant test directories and unit tests to verify changes.
- Run all tests relevant to the code you changed and confirm they pass before declaring the task complete.
- If a relevant test suite does not yet exist, clearly state what was verified manually and what remains untested.
- Before declaring a task done, run the checks for every app you changed and report the results honestly — including failures.

**Backend** (run from `backend/`):

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npm run test:db   # needs local Supabase: npm run db:local:start (Docker)
```

**Mobile** (run from `mobile/`):

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npx expo-doctor   # after dependency or config changes
```

## Backend (`backend/`)

- ES modules with `NodeNext` resolution: relative imports must end in `.js` (`import app from "./app.js"`), even from `.ts` files. Don't "fix" this.
- `src/app.ts` builds and exports the Express app; `src/server.ts` only calls `listen()`. Register routes and middleware in `app.ts`; keep the 404 and error handlers last. Follow the layering in `docs/api.md`.
- `requireAuth` protects every `/api/v1` route registered after it, and sets `req.user`. Register new routes after it. Only put a route before it if it must be public, and list it in `docs/api.md`.
- Express 5 forwards errors thrown in async handlers to the error handler — don't wrap handlers in try/catch just to call `next(err)`.
- Validate request input and environment config with `zod`.
- Tests use Vitest + supertest against the exported `app` (no running server, no network). They live in `tests/`, mirroring `src/`.
- Tests that need a real database are named `*.db.test.ts` and run with `npm run test:db` against the local Supabase stack (`backend/supabase/`); connection details come from `supabase status`, never `.env`. `npm test` skips them.
- TypeScript is pinned to `~6.0` because `typescript-eslint` doesn't support TypeScript 7. Don't upgrade it.
- Environment variables are loaded by Node's `--env-file` flag; don't add `dotenv`. They're validated in `src/config.ts` — import `config` from there instead of reading `process.env`.
- Database: Drizzle ORM with tables in `src/db/schema/`, following `docs/data-model.md`. Change the schema, then generate a migration with `npm run db:generate`. Never hand-edit generated migrations in `drizzle/` (custom migrations are the exception), never run `drizzle-kit push`, and never run `db:migrate` unless the user asks — it changes a shared database. CI's `migrate` job applies migrations to it after merge to `main`.

## Mobile (`mobile/`)

This is an Expo/React Native app. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

### Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `mobile/package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

### Commands

```bash
npx expo install <package>  # ALWAYS use instead of npm install — resolves SDK-compatible versions
npx expo start              # start the dev server
npm run typecheck           # typecheck
npm run lint                # lint
npm run format              # format with Prettier
npm test                    # unit tests (Jest)
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

### Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `mobile/src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

### Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `npx eas-cli@latest <command>`; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

### Rules

- `ios/` and `android/` are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
