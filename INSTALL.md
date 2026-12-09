# Harvest Tracker Installation Guide

How to set up and run Harvest Tracker 1.0. For features and known issues, see the
[README](README.md).

Harvest Tracker has three parts: **Supabase** (sign-in, database and photo storage), the
**backend** API in `backend/`, and the **phone app** in `mobile/`. Sections 1–6 set up a production
copy. Section 7 runs everything on your own computer for development.

## Contents

1. [Prerequisites](#1-prerequisites)
2. [Download and install dependencies](#2-download-and-install-dependencies)
3. [Set up Supabase](#3-set-up-supabase)
4. [Configuration](#4-configuration)
5. [Deploy the backend](#5-deploy-the-backend)
6. [Build and install the phone app](#6-build-and-install-the-phone-app)
7. [Run locally (for developers)](#7-run-locally-for-developers)
8. [Troubleshooting](#8-troubleshooting)
- [Appendix A: Deploying the backend on Render](#appendix-a-deploying-the-backend-on-render)

## 1. Prerequisites

### Accounts

| Account | Used for | Cost | Walkthrough |
| --- | --- | --- | --- |
| [Supabase](https://supabase.com/dashboard/sign-up) | Database, sign-in, photos | Free plan, or Pro at about $25 a month | [Connecting to your database](https://supabase.com/docs/guides/database/connecting-to-postgres) |
| [Render](https://dashboard.render.com/register) or another Node.js host | Running the backend | About $7 a month for an always-on server | [Deploy a Node Express app](https://render.com/docs/deploy-node-express-app) |
| [Expo](https://expo.dev/signup) | Building the phone app | Free plan is enough | [Create your first build](https://docs.expo.dev/build/setup/) |
| [Apple Developer Program](https://developer.apple.com/programs/enroll/) | App Store and TestFlight | $99 a year | [Enrollment](https://developer.apple.com/help/account/membership/program-enrollment/) |
| [Google Play Console](https://play.google.com/console/signup) | Google Play | $25 once | [Get started with Play Console](https://support.google.com/googleplay/android-developer/answer/6112435) |
| [GitHub](https://github.com/signup) (optional) | Deploying from the repository, automatic checks | Free | [Creating an account](https://docs.github.com/en/get-started/start-your-journey/creating-an-account-on-github) |

Each account name links to its sign-up page, and the last column links the provider's own setup
guide.

The costs are estimates for the app's starting size (a few hundred users). Plans can be changed or
scaled up as usage grows. Check each provider's pricing page for current prices.

### Hardware and software

A computer running Windows 10 or later, macOS, or Linux. Apps are built in the cloud, so you don't
need Xcode or Android Studio.

| Software | Version | Needed for |
| --- | --- | --- |
| [Node.js](https://nodejs.org/en/download) (includes npm) | 26, as in `.nvmrc` | Everything |
| [Git](https://git-scm.com/downloads) | Any recent | Cloning the repository (optional) |
| [Docker Desktop](https://docs.docker.com/desktop/) | Any recent | Section 7 only |
| [Expo Go](https://expo.dev/go), on a phone | Latest | Section 7 only |

```bash
node --version   # should print v26.x
```

## 2. Download and install dependencies

Download the code in one of two ways:

- **Without a GitHub account:** on the repository page press **Code → Download ZIP** and unzip it,
  or use the ZIP the team sent you.
- **With Git:**

  ```bash
  git clone https://github.com/JoshuaOkonkwo/DCC-6341-Harvest-Tracker.git
  cd DCC-6341-Harvest-Tracker
  ```

Install the third-party libraries listed in each part's `package.json`:

```bash
cd backend && npm install
cd ../mobile && npm install
```

## 3. Set up Supabase

The backend depends on Supabase for sign-in, photo storage and the database, so every install needs a
Supabase project. These steps use [supabase.com](https://supabase.com). Supabase can also be
[self-hosted](https://supabase.com/docs/guides/self-hosting), but the team hasn't tested that.

1. Create a project at [supabase.com/dashboard](https://supabase.com/dashboard). Pick the region
   closest to your users (for Georgia, **East US (North Virginia)**). The backend goes in the same
   region in section 5, and a project can't change region later.
2. Note these values:
   - **Project URL:** press **Connect** at the top of the dashboard.
   - **Publishable key** and **secret key** (`sb_publishable_…` and `sb_secret_…`): **Settings → API
     Keys**. The secret key gives full access to your data, so keep it private and never put it in
     the app.
   - **Connection string:** in the same **Connect** dialog, copy the **Session pooler** string and
     put your database password in place of `[YOUR-DATABASE-PASSWORD]`. If you've lost the
     password, reset it from that dialog.
3. Create the tables and photo storage. In `backend/`, create `.env` from the example and set
   `DATABASE_URL` in it (see [Configuration](#4-configuration)), then run the migrations:

   ```bash
   cp .env.example .env      # Windows Command Prompt: copy .env.example .env
   npm run db:migrate
   ```

   Run `npm run db:migrate` again whenever a new version adds migrations (in `backend/drizzle/`).
   If the code is on GitHub, the workflow in `.github/workflows/ci-cd.yml` can do this for you after
   every merge to `main`: create an environment named `production` in the repository's settings and
   add a `DATABASE_URL` secret to it.
4. In **Authentication**:
   - Turn off email confirmation on the Email provider (**Sign In / Providers → Email → Confirm
     email**). It's on by default, and version 1.0 has no confirmation screen, so new accounts can't
     finish signing up with it on. See [Supabase's guide](https://supabase.com/docs/guides/auth/passwords).
   - Set up your own email sender in the SMTP settings. Supabase's built-in sender is for testing
     only: it sends 2 emails an hour, and only to members of your Supabase team. See
     [Custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp).
     [Resend](https://resend.com)'s free plan is enough.

## 4. Configuration

Each part reads its settings from environment variables. Never commit a `.env` file (Git already
ignores them).

### Backend

| Variable | Required | What it is and where to find it |
| --- | --- | --- |
| `DATABASE_URL` | Yes | The database connection string. In Supabase, press **Connect**, choose **Session pooler**, and put your database password in it ([Supabase guide](https://supabase.com/docs/guides/database/connecting-to-postgres)). |
| `SUPABASE_URL` | Yes | Your Supabase project's address, such as `https://<project>.supabase.co`. Shown in Supabase's **Connect** dialog. |
| `SUPABASE_SECRET_KEY` | Yes | The secret key (`sb_secret_…`), under **Settings → API Keys** in Supabase ([Supabase guide](https://supabase.com/docs/guides/api/api-keys)). It bypasses all access rules, so keep it on the server only. |
| `PORT` | No | The port the server listens on. Defaults to 3000. Most hosts set it themselves, so leave it unset there. |
| `PHOTO_MAX_BYTES` | No | The largest photo upload in bytes. Defaults to 10485760 (10 MB). |
| `NODE_VERSION` | Host only | The Node.js version a host should run, for hosts that read it, such as [Render](https://render.com/docs/node-version). Set it to 26, the version in `.nvmrc`. The backend needs 26 or later. Developers can move to a newer version later by updating `.nvmrc` and this value together. |

How to set them:

- **On your own computer:** copy `backend/.env.example` to `backend/.env` and fill it in. The
  backend loads it when it starts.
- **On a host:** add them in the host's environment settings, such as
  [Render's](https://render.com/docs/configure-environment-variables). Don't upload a `.env` file.

The backend refuses to start if a required variable is missing, and names it.

### Phone app

| Variable | What it is and where to find it |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | The backend's address from section 5, such as `https://<your-service>.onrender.com`. |
| `EXPO_PUBLIC_SUPABASE_URL` | The same Supabase project address as `SUPABASE_URL`. |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The publishable key (`sb_publishable_…`), under **Settings → API Keys** in Supabase. Never use the secret key here. |

These are built into the app, so anyone who installs it can read them. That's safe for these three.

How to set them:

- **App builds** (section 6): in the build profile's `env` in `mobile/eas.json`
  ([Expo guide](https://docs.expo.dev/build/eas-json/)).
- **Running locally** (section 7): copy `mobile/.env.example` to `mobile/.env` and fill it in. For a
  backend on your own computer, `EXPO_PUBLIC_API_URL` is `http://localhost:3000` in a browser,
  `http://10.0.2.2:3000` in the Android emulator, or `http://<your computer's local IP>:3000` on a
  phone.

## 5. Deploy the backend

The backend is a standard Node.js server, so it runs on any server or hosting service that supports
Node.js 26. On the machine that will run it, with the [backend variables](#4-configuration) set:

```bash
cd backend
npm ci            # install exactly the versions in package-lock.json
npm run build     # compile TypeScript into dist/
npm start         # start the server on PORT (default 3000)
```

Check it's running by opening `<backend address>/health`, which returns `{"status":"ok"}`. That
address is the app's `EXPO_PUBLIC_API_URL`, and it must use HTTPS in production.

On a hosting service, enter the same thing as settings: `backend` as the root directory, the build
command `npm ci && npm run build`, the start command `npm start`, `/health` as the health check, and
the variables in its environment settings. [Appendix A](#appendix-a-deploying-the-backend-on-render)
walks through this on Render, the only host the team has tested.

Run it in or near your Supabase project's region, since every request queries the database several
times and distance between them slows the whole app. Use a plan that doesn't sleep: free plans
usually stop when idle and take about a minute to wake.

## 6. Build and install the phone app

1. Put the phone app's [configuration](#4-configuration) in `mobile/eas.json`, in the
   `production` profile (and `preview`, for test builds):

   ```json
   "production": {
     "autoIncrement": true,
     "env": {
       "EXPO_PUBLIC_API_URL": "https://<your-service>.onrender.com",
       "EXPO_PUBLIC_SUPABASE_URL": "https://<your-project>.supabase.co",
       "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY": "<your publishable key>"
     }
   }
   ```

2. Link the app to your Expo account. Delete `extra.eas.projectId` from `mobile/app.json` (it
   belongs to the team's account), then:

   ```bash
   cd mobile
   npx eas-cli@latest login
   npx eas-cli@latest init    # add --account <name> to choose which Expo account owns it
   ```

   To publish under your own name, also change `ios.bundleIdentifier` and `android.package` in
   `app.json` (now `com.d6ht.harvesttracker`).

3. Build a test version for Android:

   ```bash
   npx eas-cli@latest build --profile preview --platform android
   ```

   Open the link EAS gives you on an Android phone to install it. For iPhones, use TestFlight
   (step 4).

4. Build for the stores and submit:

   ```bash
   npx eas-cli@latest build --profile production --platform all
   npx eas-cli@latest submit --platform ios       # App Store Connect and TestFlight
   npx eas-cli@latest submit --platform android   # Google Play
   ```

   Before submitting:
   - **Apple:** create the app in [App Store Connect](https://appstoreconnect.apple.com) with the
     same bundle identifier. EAS asks for your Apple account the first time. See
     [Submit to the Apple App Store](https://docs.expo.dev/submit/ios/).
   - **Google:** create the app in Play Console, and give EAS a Google service account key. The
     first submission goes to the internal testing track. See
     [Submit to the Google Play Store](https://docs.expo.dev/submit/android/).
   - **New personal Google Play accounts** must run a closed test with at least 12 testers for 14
     days before they can publish to everyone. See
     [Google's testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465).
     Organization accounts don't have this rule.
   - Both stores need a privacy policy web page and their privacy forms (Apple's App Privacy, and
     Google's Data safety). Apple's reviewers also need a demo login. If children under 13 use the
     app, COPPA applies.

5. Users install **Harvest Tracker** from the store, TestFlight or the test link, open it, and sign
   up.

## 7. Run locally (for developers)

This runs a local copy of Supabase in Docker, so the real database isn't touched.

1. Start Docker Desktop, then in `backend/`:

   ```bash
   npm run db:local:start     # first run downloads several GB
   npm run db:local:migrate
   npm run dev:local          # API on http://localhost:3001
   ```

2. In another terminal, in `mobile/`:

   ```bash
   npm run start:local
   ```

   Press `w` to open it in a browser, or `i` for the iPhone simulator (Mac only).

3. To use a phone, add `-- --phone` to both commands (`npm run dev:local -- --phone` and
   `npm run start:local -- --phone`) and scan the QR code with Expo Go (Android) or the Camera app
   (iPhone). The phone and computer must be on the same Wi-Fi.

To run against a real Supabase project instead, fill in `backend/.env` and `mobile/.env` (see
[Configuration](#4-configuration)), and run `npm run dev` in `backend/` and `npx expo start` in `mobile/`.

The local database dashboard is at <http://127.0.0.1:54323>. Stop the stack with
`npm run db:local:stop`. [CONTRIBUTING.md](CONTRIBUTING.md) lists the checks to run before changing
code.

## 8. Troubleshooting

| Problem | Fix |
| --- | --- |
| `npm install` fails, or the backend asks for a newer Node | Install Node.js 26 and check with `node --version`. |
| The backend exits naming a variable | That variable is missing or invalid in `backend/.env` or the host's settings. |
| `npm run db:migrate` can't connect | Use the **Session pooler** string with your real password. Symbols in the password must be percent-encoded (`@` becomes `%40`). |
| Photos won't upload or load | The migrations haven't run. Run `npm run db:migrate`. |
| The app says "Can't reach the server" | Check `EXPO_PUBLIC_API_URL` (see [Configuration](#4-configuration)), and open `<API URL>/health` in a browser. |
| The app takes about a minute to respond after a quiet spell | The backend is on a free plan that sleeps. Use a paid instance. |
| Everything is slow | The backend and Supabase are in different regions. Put them in the same one. |
| New users can't finish signing up | Turn off **Confirm email** in Supabase (section 3, step 4). |
| Sign-up emails stop arriving | Set up your own SMTP sender (section 3, step 4). |
| The app stops working after a week without use | Supabase's free plan pauses projects after a week of inactivity. Resume it from the project's page in the Supabase dashboard, or move to Pro, which never pauses. |
| `npm run db:local:start` fails | Start Docker Desktop and try again. |
| A phone can't reach your computer in section 7 | Use `-- --phone` on both commands. On Windows, mark the Wi-Fi network as Private (Settings → Network & internet → Wi-Fi). Campus networks often block this, so use a phone hotspot instead. |
| The backend says "Server running" but nothing answers | Another program is using the port. Close it or set a different `PORT`. |
| Expo warns about dependencies | Run `npx expo-doctor`, then `npx expo install --fix`. |
| `npm run typecheck` in `mobile/` reports a route that exists | Restart `npx expo start` to refresh route types. |

## Appendix A: Deploying the backend on Render

Render's own guide: [Deploy a Node Express app](https://render.com/docs/deploy-node-express-app).

1. In the [Render dashboard](https://dashboard.render.com), choose **New → Web Service** and connect
   the repository from GitHub, GitLab or Bitbucket. (Render can also deploy a public repository by
   its URL, but then it won't redeploy automatically.)
2. Fill in:
   - **Region:** the one nearest your Supabase project. For North Virginia, choose **Virginia, USA**.
   - **Branch:** `main`
   - **[Root Directory](https://render.com/docs/monorepo-support):** `backend`
   - **Language:** Node
   - **Build Command:** `npm ci && npm run build`
   - **Start Command:** `npm start`
   - **Compute plan:** a paid plan (from $7 a month). The free plan sleeps after 15 minutes without
     requests and takes about a minute to wake.
3. Under **Advanced**, add the environment variables `DATABASE_URL`, `SUPABASE_URL`,
   `SUPABASE_SECRET_KEY` and `NODE_VERSION=26`, and set **Health Check Path** to `/health`. Leave
   `PORT` unset.
4. Create the service. When the deploy finishes, open `https://<your-service>.onrender.com/health`.
   It should show `{"status":"ok"}`.
5. Use `https://<your-service>.onrender.com` as `EXPO_PUBLIC_API_URL` in section 6.

Render redeploys automatically whenever the connected branch changes.
