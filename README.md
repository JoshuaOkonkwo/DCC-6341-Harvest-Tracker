# Harvest Tracker

A mobile app for tracking gardens, plantings, growth, and harvests — for individual growers and for organizations that share garden resources. Educational organizations can run classrooms where students complete garden activities that educators review.

**Main features:** accounts and personal dashboards · organizations with roles and invites · gardens, beds, and plantings · growth observations, milestones, and charts · harvest logging and yield comparison · QR codes for garden beds · CSV/XLSX import and export · educational classrooms and activities.

## Tech stack

| Area | Technology |
| --- | --- |
| Mobile | React Native + TypeScript with [Expo](https://expo.dev) (SDK 57) and Expo Router |
| Backend | Node.js 26 + Express 5 + TypeScript (ESM) |
| Auth, database, storage | [Supabase](https://supabase.com) (Auth, PostgreSQL, Storage) |
| Database access & migrations | [Drizzle ORM](https://orm.drizzle.team) + Drizzle Kit |
| Testing & quality | Vitest + supertest, ESLint, Prettier, TypeScript |
| CI | GitHub Actions |
| _Planned_ | Render (backend hosting), EAS (mobile builds) |

## Repository layout

```
.
├── mobile/      # Expo app (screens in mobile/src/app/)
├── backend/     # Express API
├── docs/        # Project specifications (architecture, data model, API, security, UI)
├── .github/     # CI workflow
├── AGENTS.md    # Instructions for AI coding agents
└── CONTRIBUTING.md
```

## Prerequisites

- **Node.js 26** (pinned in `.nvmrc`). A version manager such as [fnm](https://github.com/Schniz/fnm) or [nvm](https://github.com/nvm-sh/nvm) is recommended.
- **Git**
- **Expo Go** on your phone ([iOS](https://apps.apple.com/app/expo-go/id982107779) / [Android](https://play.google.com/store/apps/details?id=host.exp.exponent)), or an Android emulator. The iOS simulator requires a Mac.
- Access to the team's Supabase project (ask a teammate for the values to put in `.env`).
- **Docker** (e.g. [Docker Desktop](https://www.docker.com/products/docker-desktop/), or Docker Engine on Linux), for running the backend's database tests against a local Supabase.

## Setup

```bash
git clone https://github.com/JoshuaOkonkwo/DCC-6341-Harvest-Tracker.git
cd DCC-6341-Harvest-Tracker
```

Each app has its own dependencies and `.env`. Copy the example env files and fill in the values:

```bash
cp mobile/.env.example mobile/.env
cp backend/.env.example backend/.env
```

| File | Variable | Notes |
| --- | --- | --- |
| `mobile/.env` | `EXPO_PUBLIC_SUPABASE_URL` | Supabase project URL |
| | `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase **publishable** key — never a secret key |
| | `EXPO_PUBLIC_API_URL` | Base URL of the backend API, for example `http://localhost:3000`. On a physical phone use your computer's address on the local network, and in the Android emulator `http://10.0.2.2:3000` |
| `backend/.env` | `PORT` | Port for the API (default `3000`) |
| | `DATABASE_URL` | Supabase dashboard → **Connect** → **Session pooler** connection string |
| | `SUPABASE_URL` | Supabase project URL |
| | `SUPABASE_SECRET_KEY` | Supabase **secret** key — server only, bypasses RLS |

> `.env` files are gitignored. Never commit them. Anything prefixed `EXPO_PUBLIC_` is bundled into the app and visible to users.

Install dependencies:

```bash
cd mobile && npm install
cd ../backend && npm install
```

## Running locally

### Mobile

```bash
cd mobile
npx expo start
```

Then:

- **Phone:** scan the QR code with Expo Go (Android) or the Camera app (iOS). Your phone and computer must be on the same Wi-Fi — if that doesn't work, run `npx expo start --tunnel`.
- **Browser:** press `w`.
- **Android emulator:** start it in Android Studio, then press `a`.

### Backend

```bash
cd backend
npm run dev
```

The server refuses to start if a required `backend/.env` value is missing. The API runs at `http://localhost:3000` and reloads on save. Check it with:

```bash
curl http://localhost:3000/health   # {"status":"ok"}
```

### Database tests

Tests that need a real database (`*.db.test.ts`) run against a local Supabase in Docker, never the shared project. With Docker running:

```bash
cd backend
npm run db:local:start   # first run downloads several GB of images
npm run test:db          # applies the Drizzle migrations locally, then runs the tests
npm run db:local:stop    # when you're done
```

Local Studio (a copy of the Supabase dashboard for the local stack) is at `http://127.0.0.1:54323`.

### Running the app against local Supabase

To try things without touching the shared project, run both apps against the local stack. This overrides what your `.env` files say about Supabase, so there's nothing to change in them. It refuses to start if the stack's address isn't local.

```bash
cd backend
npm run db:local:start
npm run db:local:migrate   # after pulling new migrations or a reset
npm run dev:local
```

```bash
cd mobile
npm run start:local
```

The local API runs on port 3001, so it can run beside a normal `npm run dev`. This works on web and an iOS simulator. A physical phone or Android emulator can't reach your computer as `127.0.0.1`.

#### On a phone

Add `-- --phone` to both commands. They then use your computer's address on the local network, found each time they start, since it changes between networks:

```bash
cd backend
npm run dev:local -- --phone
```

```bash
cd mobile
npm run start:local -- --phone
```

Both print the address they chose, such as `Phone mode: using 192.168.1.23 (Wi-Fi)`. Then scan the QR code with Expo Go.

- Use `--phone` on **both**. The API builds photo links from its own Supabase address, so without it photos won't load on the phone.
- The phone and computer must be on the same Wi-Fi, and that network must let devices reach each other. Home Wi-Fi usually does; campus networks such as eduroam usually don't. A phone's hotspot is a fallback.
- **Windows:** the firewall blocks incoming connections on networks marked Public. Mark your home Wi-Fi as Private (Settings → Network & internet → Wi-Fi → your network → Private), or allow Node.js when Windows asks.
- If it picks the wrong address (for example with a VPN on), give it: `-- --phone=192.168.1.23`. `ipconfig` (Windows) or `ipconfig getifaddr en0` (Mac) shows yours.

#### On an iPhone by cable

When Wi-Fi gets in the way, plug the iPhone in with Personal Hotspot on (Settings → Personal Hotspot → Allow Others to Join), and use `--cable` instead of `--phone`. It finds the computer's address on the hotspot (`172.20.10.x`) each time it starts. Windows needs Apple's driver, from the **Apple Devices** app in the Microsoft Store.

```bash
npm start -- --cable              # mobile/, against the backend in .env (such as the deployed one)
npm run dev:local -- --cable      # backend/, against the local stack
npm run start:local -- --cable    # mobile/, against the local stack
```

- Phone and computer talk over the cable, but anything the computer sends to the internet may go through the phone's mobile data. Keep the computer on Wi-Fi too.
- On Windows, mark the new Ethernet network as Private, as above.

## Scripts

### `backend/`

| Command | Does |
| --- | --- |
| `npm run dev` | Start the API with hot reload |
| `npm run dev:local` | The same, against local Supabase |
| `npm run build` | Compile to `dist/` |
| `npm start` | Run the compiled build |
| `npm test` | Run tests once, without a database (`npm run test:watch` to watch) |
| `npm run test:db` | Run database tests against local Supabase |
| `npm run lint` | Lint (`lint:fix` to auto-fix) |
| `npm run format` | Format with Prettier (`format:check` to check only) |
| `npm run typecheck` | Type-check without emitting |
| `npm run db:generate` | Create a migration from schema changes |
| `npm run db:migrate` | Apply pending migrations to the database in `DATABASE_URL`. The shared database is migrated automatically on merge to `main` — don't run this against it by hand |
| `npm run db:studio` | Browse the database in Drizzle Studio |
| `npm run db:local:start` | Start local Supabase in Docker (`db:local:stop` to stop) |
| `npm run db:local:migrate` | Apply pending migrations to the local database only, whatever `.env` says |
| `npm run db:local:reset` | Wipe the local database, tables included; run `db:local:migrate` (or `test:db`) afterwards |

### `mobile/`

| Command | Does |
| --- | --- |
| `npx expo start` | Start the dev server |
| `npm run start:local` | The same, against local Supabase |
| `npx tsc --noEmit` | Type-check |
| `npx expo-doctor` | Diagnose dependency and config issues |
| `npx expo install <pkg>` | Add a dependency (use instead of `npm install <pkg>`) |

CI runs the same checks on every pull request, and after a merge to `main` it applies new migrations to the shared database — see [`.github/workflows/ci-cd.yml`](.github/workflows/ci-cd.yml).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) for the branch, commit, and pull request workflow. Project specifications live in [`docs/`](docs/).

## License

See [LICENSE](LICENSE).
