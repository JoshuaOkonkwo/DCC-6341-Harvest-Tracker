# Harvest Tracker

Harvest Tracker is a mobile app for iPhone and Android for recording gardens, plantings, plant growth and
harvests. It works for a single grower and for organizations that share gardens, such as community
gardens, farms and schools. Educational organizations can run classes, where educators set garden
activities and students hand in their work.

This page holds the **release notes for version 1.0**: what the app does, the bugs fixed during
development, and the known issues at hand-off.

- **To install, deploy or run the app, read the [Installation Guide](INSTALL.md).**
- The [Detailed Design Document (PDF)](docs/Detailed_Design_Document_V2.pdf) describes the system's
  design.
- Technical specifications (architecture, API, data model and security) are in [`docs/`](docs/README.md).
- Developer workflow and code conventions are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Contents

- [Release 1.0](#release-10)
  - [Features](#features)
    - [Accounts and Home](#accounts-and-home)
    - [Organizations](#organizations)
    - [Gardens, beds and plantings](#gardens-beds-and-plantings)
    - [Growth tracking](#growth-tracking)
    - [Harvests](#harvests)
    - [QR codes for garden beds](#qr-codes-for-garden-beds)
    - [Spreadsheet import and export](#spreadsheet-import-and-export)
    - [Educational classrooms](#educational-classrooms)
  - [Bugs fixed during development](#bugs-fixed-during-development)
  - [Known issues and defects](#known-issues-and-defects)
- [How it is built](#how-it-is-built)
- [Repository layout](#repository-layout)
- [License](#license)

## Release 1.0

**Released:** December 2026. This is the first release.

### Features

#### Accounts and Home

- Sign up, log in and log out with an email address and password.
- **Home** shows the week at a glance: this week's harvest totals, a snapshot of your newest
  garden, your organizations, and your recent activity.
- **Profile:** change your name, email address and password, view the Privacy page (camera
  permission), and delete your account from inside the app.

#### Organizations

- Create an organization with a name, description, logo, banner, colour, member limit, and whether
  it's public or educational.
- **Roles:** Managers run the organization and its members, Contributors record garden work, and
  Viewers can look but not change anything.
- **Invites:** share a link or a code that can have an expiry date and a limit on how many times
  it's used. Managers can revoke invites, and can show expired and revoked ones.
- Join with a link or a code, and leave an organization. Managers can change members' roles,
  remove members, reinstate them, and hand over ownership.
- **Discussion board:** each organization has a board of posts, with replies and photos. A post can
  link to a planting, observation or harvest.

#### Gardens, beds and plantings

- Personal gardens, and gardens owned by an organization. Gardens can be public, and each has a
  colour.
- **Garden access:** set a default access level for each role, and per person, including No access.
  This lets an organization limit a garden to certain people, for example letting most members
  view it while only a few can record in it.
- **Garden beds** are laid out as a grid of rows and columns, named like a seed tray (spot "B3" is
  row B, column 3).
- **Plantings:** record the crop, variety, date planted, quantity, unit and notes, and the planting's
  spot in its bed. Crop names are suggested as you type.
- Plantings can be shown as a grid or a list, and moved around the bed by dragging or tapping.
- **Photos:** up to 50 photos on each planting, viewable full screen. Photos are shrunk before upload.
- A planting can be marked finished and reopened.

#### Growth tracking

- **Observations:** dated notes with any number of measurements (such as height or leaf count) and
  photos. They can be edited and deleted.
- **Growth stages:** mark milestones from Planted through Sprouted, Flowering and First harvest to
  Crop completed, shown as a timeline on each planting.
- **Statistics:** charts of growth measurements and harvests over a chosen time range (last 7, 30
  or 90 days, last year, or custom dates up to 366 days), for one garden or all of them.

#### Harvests

- Record a harvest's date, amount, unit, where it went (such as donated or sold), notes and photos.
  Harvests can be edited and deleted.
- **Yield comparison:** compare a planting's yield with your own expected amount or with previous
  plantings of the same crop, to spot a bed or method that's doing better or worse than usual.
- Confetti for a planting's first harvest.

#### QR codes for garden beds

- Every bed has a QR code that can be printed or shared as a PDF label.
- Scan a label in the app, or with the phone's camera, to open that bed. Someone standing in the
  garden can record an observation or harvest without searching for the right bed.

#### Spreadsheet import and export

- **Export** a planting and harvest report as a CSV or Excel (XLSX) file for a chosen date range,
  for example a season's harvests for a grant or impact report.
- **Import** a garden spreadsheet, either into a new personal garden or to replace an existing one.
  The app lists any problems found in the file.

#### Educational classrooms

- In an educational organization, create **classes** with a name, section, and a description.
  Archive, restore and delete classes.
- Add educators, students and gardens to a class. Students join with a class invite code.
- **Activities:** educators set activities with instructions, a due date, and requirements such as
  a number of observations or harvests. Activities can be saved as a draft, published and closed.
  Students see them under Overdue, Upcoming and Closed.
- **Submissions:** students start their work on a planting, choose which observations, harvests
  and photos count toward the requirements, and hand it in. They can withdraw it, carry on with a
  draft, or start a new version.
- Educators see who has handed in an activity, who is late, and who is missing, and can open each
  student's work.

### Bugs fixed during development

- **Managers could reinstate members above their own role.** A manager could bring back a removed
  member with a higher role than their own. They can now only reinstate members below them.
- **Deleted accounts showed up as removed members.** After someone deleted their account, they still
  appeared on organizations' lists of removed members.
- **Two people arranging the same bed could overwrite each other.** If someone moved plantings in a
  bed while another person had it open, the second person's save replaced the first person's
  changes. The second save is now refused, so they can reload and try again.
- **Growth stages fell out of step with plantings.** Changing a planting's date or crop type, or
  reopening a finished planting, could leave its growth stages contradicting it, such as a first
  harvest dated before the planting date. Stages the app sets now follow the change, and a change
  that contradicts a stage marked by hand is refused.

### Known issues and defects

Everything agreed with the client for version 1.0 is included. The issues below are known at
hand-off.

- **Record order:** observations made in the same minute, or harvests on the same day, can appear in
  any order.
- **Old invites are never deleted** from the database, though the app hides them.
- **Photo location data:** small JPEG and PNG photos are uploaded as they are, and may still carry
  the GPS location where they were taken.
- **Removed members can still delete their own photos** in a public garden.
- **Size limits are rough guesses.** The app caps how much can be created, such as 100 gardens per
  organization, 100 beds per garden, 5,000 harvests per planting, and amounts up to 1,000,000. These
  are conservative upper bounds meant to stop runaway growth, not tuned to real use. Review them once
  you know how the app is used. They're all in `backend/src/lib/limits.ts`.

## How it is built

| Part                                | Technology                                                                                               |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Mobile app                          | React Native and TypeScript with [Expo](https://expo.dev) (SDK 58) and Expo Router                       |
| Backend API                         | Node.js 26, Express 5 and TypeScript                                                                     |
| Sign-in, database and photo storage | [Supabase](https://supabase.com) (Auth, PostgreSQL and Storage)                                          |
| Database access and migrations      | [Drizzle ORM](https://orm.drizzle.team)                                                                  |
| Hosting                             | Backend on [Render](https://render.com) (or any Node.js host), app builds on [EAS](https://expo.dev/eas) |
| Tests and checks                    | Vitest, Jest, ESLint, Prettier and GitHub Actions                                                        |

The phone app talks only to the backend API. The API checks every request's sign-in and
permissions, then reads and writes the database. Photos go to Supabase Storage through short-lived
links the API hands out.

## Repository layout

```
.
├── mobile/           The Expo app (screens are in mobile/src/app/)
├── backend/          The Express API (database migrations are in backend/drizzle/)
├── docs/             Specifications: architecture, API, data model, security, UI
├── .github/          CI checks, and database migrations applied on merge to main
├── INSTALL.md        Installation Guide
└── CONTRIBUTING.md   Workflow and code conventions
```

## License

See [LICENSE](LICENSE).
