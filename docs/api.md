# API and Component Interfaces

## Contract

The mobile app communicates with the Express backend over HTTPS using UTF-8 JSON. Application endpoints are rooted at `/api/v1` and, when protected, require `Authorization: Bearer <Supabase access token>`. File bytes never pass through the API as JSON; they transfer through signed Storage URLs (see [File interface](#file-interface)).

The health check, `GET /health`, is intentionally outside `/api/v1` and unauthenticated so hosting platforms can probe it. It returns `{ "status": "ok" }`.

### Responses

Single resources are returned directly. Collections return an envelope so pagination has somewhere to live:

```json
{
  "items": [],
  "nextCursor": "opaque-string-or-null"
}
```

Clients page with `?limit=` and `?cursor=` (the previous response's `nextCursor`); `nextCursor` is `null` on the last page. Each endpoint enforces a maximum `limit`.

### Errors

Errors use standard HTTP status codes and a single body shape:

```json
{ "error": "You do not have permission to update this garden bed." }
```

| Status | When |
| --- | --- |
| `400` | Malformed JSON, or input that fails validation (wrong types, missing or unknown fields) |
| `401` | Missing, invalid, or expired access token |
| `403` | The caller can see the resource but isn't allowed to perform this action |
| `404` | The resource doesn't exist, **or** the caller isn't allowed to see it |
| `409` | The request conflicts with current state (duplicate membership, member limit reached, the owner leaving) |
| `429` | Too many failed tries at something open to guessing, such as an invite code. Safe to retry after waiting |
| `500` | Unexpected server error — the message is always the generic `"Internal server error"` and details are only logged |
| `503` | A service the API depends on (e.g. Supabase Auth while checking a token) couldn't be reached. Safe to retry; the message is the same generic one as `500` |

Returning `404` for resources the caller can't see avoids revealing that private records exist. Messages may name invalid fields but must never reveal private data.

Requests are validated with `zod`. Mutations reject unknown fields.

### Limits

Creating past one of the limits in [data-model.md](data-model.md#limits) is refused with `409` and a message naming the limit, such as "This garden already has 100 beds, the most it can have." Nothing is saved. The routes and their limits:

- `POST /organizations`: organizations the caller owns, and organizations they're an active member of.
- Joining with an organization code or link, and reinstating a removed member: organizations that person is an active member of.
- Transferring ownership: organizations the new owner already owns.
- `POST /gardens`: the organization's gardens, or the caller's personal gardens.
- `POST /gardens/:gardenId/garden-beds`: the garden's beds.
- `POST /garden-beds/:gardenBedId/plantings`: the bed's plantings, finished ones included.
- `POST /plantings/:plantingId/observations` and `POST /plantings/:plantingId/harvests`: the planting's observations, or its harvests.
- `POST /organizations/:organizationId/classrooms`: the organization's classes, archived ones included.
- `POST /classrooms/:classroomId/activities`: the class's activities.
- Importing a spreadsheet as a new garden: the caller's personal gardens (`409`). A spreadsheet with more beds or plantings than the limits allow is reported as row errors, and nothing is imported.

Amounts (`initialQuantity`, `yieldQuantity`, expected yields, and spreadsheet quantities) must be at most 1,000,000, otherwise `400`.

## Route organization

Routes are RESTful and resource-oriented: plural nouns and standard HTTP methods — `GET` reads, `POST` creates or starts an operation, `PATCH` updates selected fields, and `DELETE` removes or archives a resource. Nest paths only for a real parent-child relationship (e.g. a bed's plantings), not to mirror the whole data model.

Expected route groups:

- `/me` — the authenticated user's profile
- `/dashboard` — the authenticated user's dashboard summary
- `/organizations` — organizations, their members and invites, and their discussion board
- `/discussion-posts` and `/discussion-replies` — one discussion post or reply by id, and a post's replies
- `/organization-members` and `/organization-invites` — one membership or invite by id
- `/classrooms` and `/classroom-members` — classes, their members, gardens, and activities
- `/activities` — one classroom activity by id, who has submitted it, and students' work on it
- `/submissions` — one version of a student's work on an activity, and its evidence
- `/gardens` and `/garden-beds` — gardens, beds, plantings, observations, milestones, harvests, and who can access a garden
- `/plantings`, `/photos`, `/observations`, `/milestones`, and `/harvests` — one planting, photo, observation, milestone, or harvest by id, and a planting's photos, observations, milestones, and harvests
- `/files` — signed file transfers
- `/reports` — imports and exports

Example routes:

```text
GET   /api/v1/me
GET   /api/v1/dashboard
GET   /api/v1/garden-beds/:gardenBedId
POST  /api/v1/garden-beds/:gardenBedId/plantings
POST  /api/v1/classrooms/:classroomId/activities
PATCH /api/v1/activities/:activityId
```

Code is layered in `backend/src/`:

| Layer | Folder | Responsibility |
| --- | --- | --- |
| Routes | `routes/` | HTTP concerns: parse and validate input, call a service, shape the response |
| Services | `services/` | Business rules and authorization checks |
| Repositories | `repositories/` | Database access through Drizzle |
| Middleware | `middleware/` | Cross-cutting concerns: authentication, 404 and error handling |

Every route needs input validation, authorization, and tests.

## Endpoints

### Get your profile

`GET /api/v1/me`

Returns the caller's profile. Requires authentication.

```json
{
  "id": "8ed216a7-27bb-4afe-a3eb-5b57b8fc3a32",
  "firstName": "Maya",
  "lastName": "Chen",
  "createdAt": "2026-10-25T14:03:00.000Z",
  "updatedAt": "2026-10-25T14:03:00.000Z"
}
```

Responses:

- `200`: the caller's profile
- `401`: missing or invalid access token
- `404`: the caller has no profile

### Update your profile

`PATCH /api/v1/me`

Updates the authenticated caller's first and last name. Both fields are required and follow the same validation as profile creation. The server takes the profile ID from the caller's access token.

- `200`: the updated profile, in the same format as `GET /api/v1/me`
- `400`: invalid body or unknown fields
- `401`: missing or invalid access token
- `404`: the caller has no profile

### Delete your account

`DELETE /api/v1/me`

Deletes the caller's account. The caller types their password again, which the server checks with Supabase Auth, so a phone left signed in isn't enough.

Request body (unknown fields are rejected):

```json
{ "password": "the account's current password" }
```

| Field | Required | Notes |
| --- | --- | --- |
| `password` | yes | 1 to 200 characters, not trimmed |

What it does (see [data-model.md](data-model.md#1-profile) for each table):

- The profile stays, renamed "Deleted user", so records others rely on keep their author.
- Personal gardens are deleted with everything in them, including their photo files.
- Every organization membership ends, as leaving does, which also removes class places and per-garden access settings. Records in organization gardens stay.
- The Supabase login is soft-deleted: its sessions end and its email is freed for a new sign-up. Access tokens already issued keep working until they expire (see [security.md](security.md#1-authentication)).

The database changes go first, then Storage, then Auth, all in one transaction: if Storage or Auth fails, the database changes are undone and the request can be retried.

Responses:

- `204`: the account was deleted
- `400`: invalid body or unknown fields
- `401`: missing or invalid access token
- `403`: the password is wrong ("That password isn't right.")
- `409`: the caller owns an organization ("Transfer ownership of Green Club before deleting your account.")
- `429`: 5 wrong passwords within 15 minutes for this account

### Create your profile if missing

`POST /api/v1/me`

A fallback for a missing profile. The database creates the profile at sign-up (see [data-model.md](data-model.md#1-profile)), so this normally returns the existing profile unchanged. Idempotent: it never overwrites an existing profile. Requires authentication.

Request body (unknown fields are rejected):

```json
{
  "firstName": "Maya",
  "lastName": "Chen"
}
```

| Field | Required | Notes |
| --- | --- | --- |
| `firstName` | yes | 1 to 100 characters, whitespace trimmed |
| `lastName` | yes | 1 to 100 characters, whitespace trimmed |

Responses:

- `201`: the profile was created
- `200`: the profile already existed; it is returned unchanged
- `400`: invalid body or unknown fields. The message names each invalid field
- `401`: missing or invalid access token

### Get your dashboard

`GET /api/v1/dashboard`

Returns the caller's dashboard summary as one object. Requires authentication. The response includes `Cache-Control: no-store`.

| Query parameter | Required | Notes |
| --- | --- | --- |
| `timeZone` | no | A time zone name such as `America/New_York`. Defaults to `UTC`. Invalid names and non-string values return `400`. Determines today and the Sunday-start week in the viewer's calendar |

Example response for a caller with a personal garden and active organization membership follows.

```json
{
  "profile": {
    "firstName": "Maya",
    "lastName": "Chen"
  },
  "gardenCount": 1,
  "gardenSnapshot": {
    "id": "b619b6b2-1285-4c55-b4b3-418564e01b88",
    "name": "Back yard",
    "plantCount": 2
  },
  "latestHarvest": {
    "id": "0d1f7a52-6f0e-4d7b-9a3e-2c4b8f1e5a90",
    "plantingId": "5b6c1d2e-3f40-4a5b-8c7d-9e0f1a2b3c4d",
    "cropName": "Basil",
    "variety": "Genovese",
    "quantity": 0.3,
    "unit": "kg",
    "harvestedOn": "2026-01-07",
    "gardenName": "Back yard",
    "bedName": "Bed A"
  },
  "weeklyYield": [{ "quantity": 0.8, "unit": "kg" }],
  "dailyYield": [
    { "day": "2026-01-04", "kg": 0 },
    { "day": "2026-01-05", "kg": 0.5 },
    { "day": "2026-01-06", "kg": 0.3 }
  ],
  "recentPlantings": [
    {
      "id": "5b6c1d2e-3f40-4a5b-8c7d-9e0f1a2b3c4d",
      "cropName": "Basil",
      "variety": "Genovese",
      "bedName": "Bed A",
      "gardenId": "b619b6b2-1285-4c55-b4b3-418564e01b88",
      "gardenName": "Back yard"
    }
  ],
  "organizationCount": 2,
  "community": {
    "id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
    "name": "Garden Club",
    "roleName": "Contributor",
    "isOwner": false,
    "memberCount": 3,
    "workGardenCount": 3,
    "viewOnlyGardenCount": 1,
    "lastActivity": {
      "kind": "harvest",
      "cropName": "Kale",
      "at": "2026-01-06T09:15:00.000+00:00"
    }
  }
}
```

| Field | Meaning |
| --- | --- |
| `profile` | The caller's first and last name from their profile |
| `gardenCount` | Number of personal gardens owned by the caller |
| `gardenSnapshot` | Newest personal garden by `createdAt`, with garden id as the ascending tie-breaker. `null` when there are no personal gardens |
| `gardenSnapshot.plantCount` | Number of active planting records across the garden's beds. Each record is a crop or batch, so this is an active planting count |
| `latestHarvest` | The most recent harvest in the caller's personal gardens: the latest `harvestedOn` day, then the latest recorded. `harvestedOn` is the calendar day (`YYYY-MM-DD`), and `quantity` and `unit` are as recorded. `null` when there is none |
| `weeklyYield` | Recorded harvest quantities from Sunday through today inclusive, grouped by compatible unit; e.g. `{ "quantity": 3.8, "unit": "kg" }`. Empty when none were recorded in that range |
| `dailyYield` | Every day from Sunday through today, Sunday first, each with that day's harvests by weight in the caller's personal gardens, converted to kg (`0` on a day without one). Count and custom units are left out, since they can't be added to weights |
| `recentPlantings` | One planting for each of up to three gardens, personal or an organization's, that the caller was most recently active in, newest first: the unfinished planting there they most recently recorded something on (planted it, or added an observation, harvest, or growth stage). Only gardens they can still see. All activity in one garden gives one |
| `organizationCount` | Number of organizations where the caller has an `active` membership |
| `community` | The organization the caller was most recently active in, as it is for them. `null` without an `active` membership |
| `community.logoUrl` | A short-lived link to view the organization's logo, or `null` when it has none |
| `community.roleName`, `community.isOwner` | The caller's role there, and whether they own it |
| `community.memberCount` | Active members only. Invited and removed memberships are excluded |
| `community.workGardenCount` | Its gardens where the role the caller acts as has `add_observation`: where they can record. The owner can work in all of them |
| `community.viewOnlyGardenCount` | Its gardens the caller can view but not record in. Gardens they have no access to aren't counted |
| `community.lastActivity` | The newest planting, observation, harvest, or growth stage (`kind`) the caller recorded in its gardens, with the planting's crop and when it was recorded (`at`, ISO 8601). `null` when there is none |

The organization is the one holding the newest planting, observation, harvest, or growth stage the caller recorded, by when it was recorded, counting only gardens they can still view. Without any, it's the one they joined most recently, then by id. Its garden counts follow the [authorization rule](data-model.md#authorization-rule). Its member count differs from `GET /api/v1/organizations/:organizationId`, which counts invited and active members for member-limit purposes.

The organization fields don't depend on personal gardens: someone in an organization with no personal garden gets `gardenCount: 0`, `gardenSnapshot: null`, `latestHarvest: null`, `weeklyYield: []`, and the organization.

The harvest fields cover only the caller's personal gardens, including completed plantings and records entered by someone else. They exclude organization gardens and other users' personal gardens. Expected planting yields do not populate them.

The `timeZone` determines the current calendar date and the preceding Sunday (today itself on Sunday). Harvests are calendar dates stored at noon UTC: the stored UTC date is compared to those boundaries without shifting a harvest into another day. Future harvest dates and dates before Sunday are excluded from the weekly total.

In `weeklyYield`, weights (`g`, `kg`, `oz`, `lb`, ignoring case and surrounding whitespace) are converted to kg at read time. Custom/count units stay separate and combine only with an identical trimmed spelling. PostgreSQL sums numeric quantities before they are returned as numbers in the existing response contract; empty groups are omitted rather than returned as zeroes.

Home refreshes when focused, when returning to the foreground, when pulled down, and once at the next local midnight while visible. Only pulling down shows the refresh spinner. The midnight timeout is rescheduled each day and on foregrounding to handle daylight-saving and device time-zone changes; it is cleared on backgrounding, blur, and unmount. There is no minute polling.

The service owns one read-only, repeatable-read transaction and passes its executor to the repository to read the profile and summary so the counts and snapshot are consistent. It has no request body or pagination.

Responses follow the global error format.

- `200` returns the dashboard, including for a caller with no personal gardens or organizations.
- `400` indicates an invalid `timeZone`.
- `401` indicates a missing, invalid, or expired access token.
- `500` indicates an unexpected error, including a missing profile in the current implementation.
- `503` indicates an authentication dependency is unavailable, as handled by the authentication middleware.

### Create an organization

`POST /api/v1/organizations`

Creates an organization. In the same database transaction, the caller becomes its **owner** and an `active` member with the top role, Manager. Requires authentication.

Request body (unknown fields are rejected):

```json
{
  "name": "Garden Club",
  "organizationType": "standard",
  "description": "Optional",
  "isPublic": false,
  "memberLimit": 25
}
```

| Field | Required | Notes |
| --- | --- | --- |
| `name` | yes | 1 to 75 characters, whitespace trimmed |
| `organizationType` | yes | `standard` or `educational` |
| `description` | no | Up to 500 characters |
| `isPublic` | no | Defaults to `false` |
| `memberLimit` | no | Whole number, from 1 to 2147483647. Omit for no limit |

Responses:

- `201`: the created organization
- `400`: invalid body or unknown fields. The message names each invalid field
- `401`: missing or invalid access token

### Update an organization

`PATCH /api/v1/organizations/:organizationId`

Changes an organization's settings. Only an `active` member whose role has the `manage_organization` capability can do this (Managers and the owner). Requires authentication. Send only the fields to change, and at least one (unknown fields are rejected).

```json
{
  "name": "Garden Club",
  "description": "Optional",
  "isPublic": true,
  "memberLimit": 25,
  "organizationType": "educational",
  "color": "plum"
}
```

| Field | Notes |
| --- | --- |
| `name` | 1 to 75 characters, whitespace trimmed. Only checked when sent, so an older organization with a longer name can still change other settings |
| `description` | Up to 500 characters. `null` clears it |
| `isPublic` | `true` or `false` |
| `memberLimit` | Whole number, from 1 to 2147483647. `null` removes the limit. Can't be lower than the number of `invited` and `active` members |
| `organizationType` | `standard` or `educational`. A standard organization can be changed to educational, but an educational one can't be changed back |
| `color` | The organization's accent colour: one of the class card colours (`green`, `teal`, `blue`, `indigo`, `plum`, `rose`, `amber`, `slate`). `null` goes back to the automatic colour |

Responses:

- `200`: the updated organization
- `400`: invalid id or body, unknown fields, or an empty body. The message names each invalid field
- `401`: missing or invalid access token
- `403`: the caller is an active member whose role doesn't have `manage_organization`
- `404`: the organization doesn't exist, or the caller isn't a member
- `409`: the member limit is lower than the current number of invited and active members, or an educational organization was changed back to standard

### List your organizations

`GET /api/v1/organizations`

Lists the organizations the caller is an `active` member of, newest first. Invited and removed memberships aren't included. Requires authentication. Takes `?limit=` (1 to 100, default 20) and `?cursor=`, and returns `{ "items": [...], "nextCursor": "..." | null }`. Each item has the same shape as [one organization](#get-an-organization).

Responses:

- `200`: a page of organizations (empty when the caller belongs to none)
- `400`: an invalid `limit` or `cursor`
- `401`: missing or invalid access token

### Get an organization

`GET /api/v1/organizations/:organizationId`

Returns one organization the caller is an `active` member of. Requires authentication.

```json
{
  "id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  "name": "Garden Club",
  "description": null,
  "organizationType": "standard",
  "isPublic": false,
  "memberLimit": 25,
  "color": null,
  "bannerUrl": null,
  "logoUrl": "https://…/organizations/7c9e…/4f1a….jpg?token=…",
  "createdByUserId": "8ed216a7-27bb-4afe-a3eb-5b57b8fc3a32",
  "createdAt": "2026-10-25T14:03:00.000Z",
  "updatedAt": "2026-10-25T14:03:00.000Z",
  "memberCount": 3,
  "role": { "id": "…", "name": "Manager" },
  "capabilities": ["add_harvest", "manage_members", "view", "…"]
}
```

- `memberCount` is the number of `invited` and `active` members, which is what `memberLimit` counts.
- `bannerUrl` and `logoUrl` are short-lived links to view the organization's [pictures](#organization-pictures), or `null` when it has none. The list of organizations has them too. They aren't stored: ask again once one expires.
- `role` is the caller's own membership role, and `capabilities` lists every capability the caller has (garden, organization, and classroom), sorted. The owner has every capability. A client can use them to hide actions the caller can't take, such as editing settings without `manage_organization`. The API still enforces them.
- `ownerUserId` is the owner, and `isOwner` says whether that's the caller.
- Becoming educational turns classes on. Nobody's role changes: every kind of organization uses Manager, Contributor, and Viewer.
- `isPublic` is stored and returned, but nothing uses it yet: public organizations aren't designed.

Responses:

- `200`: the organization
- `400`: an invalid id
- `401`: missing or invalid access token
- `404`: the organization doesn't exist, or the caller isn't an active member of it

### This month in an organization

`GET /api/v1/organizations/:organizationId/this-month?timeZone=America/Chicago`

What the organization's gardens recorded from the 1st of this month to today, in the caller's time zone (`timeZone` is an IANA zone, UTC when left out). Counts only: harvests come in many units, so amounts aren't added up. Only gardens the caller can see are counted, so a garden hidden from them doesn't show through. Harvest and planting dates are calendar days; an observation counts on its day in the caller's time zone.

```json
{ "from": "2026-06-01", "harvests": 12, "observations": 30, "plantings": 4 }
```

- `200`: the counts (`plantings` are plantings started this month)
- `400`: an unknown time zone
- `401`: missing or invalid access token
- `404`: the organization doesn't exist, or the caller isn't an active member

### Organization pictures

An organization can have a **banner** (a wide picture across the top of its page) and a **logo** (a square that stands for it in lists). Changing either takes `manage_organization`. Without them the app draws a pattern in the organization's `color`; without a logo it shows the middle of the banner. They upload the same way as planting photos (see [File interface](#file-interface)):

| Endpoint | What it does |
| --- | --- |
| `POST /api/v1/organizations/:organizationId/picture-uploads` | Body `{ "filename", "mediaType", "byteSize" }`, as for a planting photo (JPEG or PNG, up to the photo size limit). Records a pending file under the organization and returns `201` with `{ "storedFileId", "uploadUrl" }` |
| `PUT /api/v1/organizations/:organizationId/banner` | Body `{ "storedFileId" }`. Once the file is uploaded, makes it the banner. The banner it replaces is deleted, file and all. Returns the organization, as `GET` does |
| `DELETE /api/v1/organizations/:organizationId/banner` | Removes the banner and deletes its file. Returns the organization. Removing one that isn't there isn't an error |
| `PUT` and `DELETE /api/v1/organizations/:organizationId/logo` | The same, for the logo |

Rules these endpoints enforce:

- A caller who isn't an `active` member gets `404`; one without `manage_organization` gets `403`.
- Only the person who started an upload can use it, only for the organization it was started for, and only once (a file can't be both the banner and the logo). Anything else gets `404` "Picture upload not found.".
- A file that hasn't arrived in Storage yet gets `409`. One that isn't what was promised (size or type) gets `400`, and is deleted.
- The app crops and shrinks pictures before uploading them; the API doesn't resize anything.
- Only members get the banner. The logo also goes to anyone looking up a working invite code, and to Home's community card (see [Joining with an invite](#joining-with-an-invite) and [Get your dashboard](#get-your-dashboard)).

### Discussion board

Every organization has one discussion board: posts, newest first, each with replies under it, one level deep, as in Google Classroom's Stream. Every `active` member reads it. `post_discussion` (Managers and Contributors) writes posts and replies; `moderate_discussion` (Managers) deletes anyone's. The owner holds both. The board updates when it's asked for again; nothing is pushed.

| Endpoint | What it does | Needs |
| --- | --- | --- |
| `GET /api/v1/organizations/:organizationId/discussion-posts` | The board's posts, newest first, in pages | Membership |
| `POST /api/v1/organizations/:organizationId/discussion-posts` | Writes a post (`201`, the post) | `post_discussion` |
| `POST /api/v1/organizations/:organizationId/discussion-photo-uploads` | Body `{ "filename", "mediaType", "byteSize" }`, as for a planting photo. Records a pending file and returns `201` with `{ "storedFileId", "uploadUrl" }` | `post_discussion` |
| `GET /api/v1/organizations/:organizationId/discussion-photos` | Every photo on the board, newest post first, in pages | Membership |
| `GET /api/v1/discussion-posts/:postId` | One post | Membership |
| `PATCH /api/v1/discussion-posts/:postId` | Changes your own post's text, photos, or links. Returns the post | `post_discussion`, and being its author |
| `DELETE /api/v1/discussion-posts/:postId` | Deletes the post, its replies, and its photos' files (`204`) | Being its author, or `moderate_discussion` |
| `GET /api/v1/discussion-posts/:postId/replies` | The post's replies, oldest first, in pages | Membership |
| `POST /api/v1/discussion-posts/:postId/replies` | Body `{ "body" }`. Writes a reply (`201`, the reply) | `post_discussion` |
| `PATCH /api/v1/discussion-replies/:replyId` | Body `{ "body" }`. Changes your own reply. Returns the reply | `post_discussion`, and being its author |
| `DELETE /api/v1/discussion-replies/:replyId` | Deletes the reply (`204`) | Being its author, or `moderate_discussion` |

A post's body is `{ "body", "photoIds"?, "links"? }`:

- `body`: 1 to 2000 characters. A post needs text, even with photos.
- `photoIds`: up to 4 `storedFileId`s from `discussion-photo-uploads`, in the order to show them. The first is shown large.
- `links`: up to 3 of `{ "kind": "planting" | "observation" | "harvest", "id" }`, with no repeats.

`PATCH` takes the same fields, each optional, and each one sent replaces the whole of it: photos left out of `photoIds` are deleted, file and all. A change sets `editedAt`. A reply is text only, 1 to 1000 characters.

A post looks like this:

```json
{
  "id": "…",
  "organizationId": "…",
  "author": { "userId": "…", "firstName": "Ana", "lastName": "Lee" },
  "body": "The tomatoes are flowering!",
  "createdAt": "2026-12-01T15:04:05.000Z",
  "editedAt": null,
  "photos": [{ "storedFileId": "…", "url": "https://…" }],
  "links": [
    {
      "id": "…",
      "kind": "harvest",
      "locked": false,
      "recordId": "…",
      "plantingId": "…",
      "cropName": "Tomato",
      "variety": "Roma",
      "bedName": "Bed A",
      "gardenName": "School garden",
      "date": "2026-11-30T12:00:00.000Z",
      "yieldQuantity": "2.5",
      "yieldUnit": "kg"
    },
    { "id": "…", "kind": "planting", "locked": true }
  ],
  "replyCount": 3,
  "latestReply": {
    "id": "…",
    "postId": "…",
    "author": { "userId": "…", "firstName": "Sam", "lastName": "Ortiz" },
    "body": "Nice!",
    "createdAt": "…",
    "editedAt": null,
    "actions": []
  },
  "actions": ["edit", "delete"]
}
```

- `date` is when the planting was planted, the observation made, or the harvest picked. `yieldQuantity` and `yieldUnit` are set only for a harvest.
- A link to a record in a garden the caller can't see is `locked`, with only its `id` and `kind`, so its name isn't revealed. Its author could see it when they linked it.
- When the linked record is deleted, the link goes with it; the post stays.
- `actions` lists what the caller may do: `edit` (their own, with `post_discussion`) and `delete` (their own, or anyone's with `moderate_discussion`).
- A board photo is `{ "storedFileId", "postId", "url", "createdAt" }`.

Rules these endpoints enforce:

- A caller who isn't an `active` member gets `404`, for the organization and for its posts and replies alike. A member without the capability gets `403`.
- A link must be to a planting, observation, or harvest in one of the organization's gardens that the poster can see. Anything else, including a record that doesn't exist, gets `400` "Link a planting, observation, or harvest from one of this organization's gardens that you can see.", so private records aren't revealed.
- Photos follow the planting photo rules: only the person who started an upload can use it, only on this organization's board, and only once (`404` "Photo upload not found."); one that hasn't arrived gets `409`; one that isn't what was promised gets `400`, and is deleted. Discussion photos are stored under `discussions/<organizationId>/`.
- Each person can write 10 posts and replies a minute; the next gets `429` "You're posting too fast. Wait a minute and try again."
- A photo uploaded but never put on a post stays in Storage. Nothing removes them yet, as with planting photos.
- Removing a member, or deleting an account, keeps their posts and replies (a deleted account's show as "Deleted user").

### Gardens and garden beds

A garden is personal (owned by one person) or belongs to an organization. A bed lives in one garden, and has a grid that its plantings sit on. These endpoints require authentication. What a caller may do in a garden (see and add beds, and so on) comes from the [authorization rule](data-model.md#authorization-rule): the owner of a personal garden has full control and nobody else has any access, and on an organization garden it is the capabilities of the member's role, or of their [garden override](#members-invites-and-garden-access). Only the garden capabilities decide what a caller may do here, never organization ones like `manage_members`.

Changing or deleting the garden itself takes `edit_garden`, the same way as every other garden capability, so a garden override can give it or take it away. The organization's owner always has it.

> **Overruled (2026-11-10):** this used to go by role name (Manager or Educator) and ignore overrides, through a `canManage` field. That field is gone; use `capabilities`.

A garden can be made **public** with `isPublic`. Anyone signed in can then view it, its beds, plantings, and photos, by its link or a bed's QR code. It is never listed for them, and editing still needs the usual capabilities. Gardens start private.

| Endpoint | What it does | Needs |
| --- | --- | --- |
| `POST /api/v1/gardens` | Creates a garden (`201`). Personal unless `organizationId` is given | Anyone for a personal garden. `create_garden` in the organization for an organization garden |
| `GET /api/v1/gardens` | Lists the gardens the caller can see: their own personal gardens, and organization gardens where their role or override has `view`. Newest first. `?organizationId=` narrows it to that organization's gardens, under the same rule Each also has `organizationName` (`null` for a personal garden), `bedCount`, and `currentPlantingCount` (its unfinished plantings) | Signed in. With `organizationId`, an `active` member of that organization |
| `GET /api/v1/gardens/:gardenId` | One garden, with `organizationName` (see below) | `view` |
| `PATCH /api/v1/gardens/:gardenId` | Changes a garden: its name, description, colour, or whether it's public | `edit_garden` |
| `DELETE /api/v1/gardens/:gardenId` | Deletes a garden and everything under it (`204`) | The same |
| `POST /api/v1/gardens/:gardenId/garden-beds` | Adds a bed (`201`) with a grid of the given size | `create_bed` |
| `GET /api/v1/gardens/:gardenId/garden-beds` | Lists the garden's beds, oldest first. Each also has `plantedCells`: the `{ "gridRow", "gridColumn" }` of every unfinished planting in it, by row then column | `view` |
| `GET /api/v1/garden-beds/qr/:qrIdentifier` | The bed a QR code names, the same response as by id | `view` |
| `GET /api/v1/garden-beds/:gardenBedId` | One bed | `view` |
| `PATCH /api/v1/garden-beds/:gardenBedId` | Changes a bed, including the size of its grid | `edit_bed` |
| `DELETE /api/v1/garden-beds/:gardenBedId` | Deletes a bed and everything under it (`204`) | `edit_bed` |

Create a garden with a body like this (unknown fields are rejected). A bed takes `name`, `description`, `gridRows`, and `gridColumns`:

```json
{ "name": "Back yard", "description": "Optional", "organizationId": "…", "isPublic": false, "color": "teal" }
```

| Field | Required | Notes |
| --- | --- | --- |
| `name` | yes | 1 to 100 characters, whitespace trimmed. Names aren't unique |
| `description` | no | Up to 500 characters |
| `organizationId` | no | Gardens only. Makes it an organization garden |
| `isPublic` | no | Gardens only. Defaults to `false` |
| `color` | no | Gardens only. One of the class card colours: `green`, `teal`, `blue`, `indigo`, `plum`, `rose`, `amber`, `slate`. Returned as `null` until one is picked; the app then works one out from the garden's id |
| `gridRows`, `gridColumns` | yes, for a bed | Beds only. Whole numbers from 1 to 13: the size of the bed's grid |

> **Overruled (2026-11-10):** the grid used to be beds placed in cells of the garden's grid. It moved to plantings in cells of each bed's grid, because a bed is the space people plan crops in.

`PATCH` sends only the fields to change and at least one. `description: null` clears it. A garden's `PATCH` takes `name`, `description`, `isPublic`, and `color` (`color: null` goes back to the automatic colour; it can't change owner). A bed's takes `name`, `description`, `gridRows`, and `gridColumns`. A bed's `qrIdentifier` never changes when the bed is renamed.

A single garden (from `GET`, `POST`, or `PATCH`) includes `organizationName`: its organization's name for an `active` member of that organization, and `null` for anyone else (someone viewing a public garden by its link), so a private organization isn't revealed. It's `null` for a personal garden too.

Gardens and single beds include `capabilities`, the garden capabilities the caller holds on that garden (for example `["view", "create_bed", "edit_bed"]`), so a client can hide actions the caller can't use. The API still enforces them. A list of beds doesn't repeat them: use the garden's. Whether the caller may change or delete the garden itself is `edit_garden` in `capabilities`. On an organization garden, `capabilities` also includes `manage_permissions` when the caller's organization role has it, so a client can offer to change who can access the garden; that one comes from the organization role, not from the garden's overrides.

Rules these endpoints enforce:

- A caller who can't see a garden, or a bed in it, gets `404`, the same as for one that doesn't exist, so private gardens aren't revealed. That includes a member whose role has no access to that garden (a "no access" role override) and anyone who isn't the owner of a personal garden.
- A caller who can see it but lacks the capability gets `403`.
- `GET /api/v1/gardens?organizationId=` never includes personal gardens. A caller who isn't an `active` member of the organization, or asks about one that doesn't exist, gets `404` "Organization not found." either way. Gardens the member's role can't view are left out, so they may get an empty page. A value that isn't a uuid gets `400`.
- Deleting a bed removes everything under it, including the Storage files of its plantings' photos. If Storage fails, the bed is kept and the delete can be retried. The rest are removed by their own tables as those arrive.
- A bed's grid can grow, but it can't shrink past an unfinished planting in a cell it would lose: `PATCH` answers `409` "Move or delete Tomato first.", naming one such planting, and changes nothing.
- A caller who can see a garden but may not change or delete it gets `403`. One who can't see it gets `404`, as above. Changing or deleting it takes `edit_garden`, so a garden override can give it or take it away.
- Deleting a garden removes its beds and everything under them, including the Storage files of every planting's photos, like deleting each bed. If Storage fails, the garden is kept and the delete can be retried.
- Access for students through a classroom, and overrides on a single bed or planting, aren't applied yet. Only the owner, the member's role, and the garden override count.

Other responses: `400` for an invalid body, query, cursor, or id (including a grid size outside 1 to 13), `401` for a missing or invalid access token, `404` for an organization the caller isn't an active member of when creating an organization garden, and `409` for a bed that can't shrink.

#### Bed QR codes

A bed's printed QR code holds this link, built by the mobile app from the bed's `qrIdentifier` (`mobile/src/features/gardens/qr-link.ts`):

```text
harvesttracker-d6ht://beds/qr/<qrIdentifier>
```

- Printed labels outlive app versions, so this format must never change. A test locks it.
- The code is drawn on the phone from the bed response; no endpoint generates it. Anyone with `view` on the bed can show and print it, since the code only names the bed.
- The identifier never changes, so printing again gives the same code and old labels keep working. There is no way yet to replace a bed's code.
- `GET /api/v1/garden-beds/qr/:qrIdentifier` finds the bed a code names. A code gives no extra access: it needs `view` on the bed, and a caller without it gets the same `404` as for a code that doesn't exist. A value that isn't a uuid gets `400`.
- The app scans a code from the Gardens tab. Scanning a label with the phone's own camera opens the same link in the app, at the route `beds/qr/[qrIdentifier]`. Both look the bed up with this endpoint. Someone signed out is asked to sign in first, then brought back to the bed.
- The scheme is distinctive because no app owns a custom scheme, and two apps claiming the same one could open each other's links. It doesn't stop another app copying it on purpose: that takes verified `https` links, which need a hosted domain.

### Plantings

A planting is one crop or batch in one bed. Access comes from the bed's garden, the same way as for beds.

| Endpoint | What it does | Needs |
| --- | --- | --- |
| `GET /api/v1/garden-beds/:gardenBedId/plantings` | Lists the bed's plantings, newest first | `view` |
| `POST /api/v1/garden-beds/:gardenBedId/plantings` | Adds a planting (`201`), recording the caller as who added it | `create_planting` |
| `GET /api/v1/plantings/:plantingId` | One planting | `view` |
| `PATCH /api/v1/plantings/:plantingId` | Changes a planting, moves it, or finishes or reopens it | `edit_planting` |
| `PATCH /api/v1/garden-beds/:gardenBedId/planting-positions` | Body `{ "moves": [...], "expectedPositions": [...] }` moves several plantings at once, up to 169. Both arrays contain `{ "plantingId", "gridRow", "gridColumn" }`. Returns the bed's unfinished plantings | `edit_planting` |
| `DELETE /api/v1/plantings/:plantingId` | Deletes a planting, its observations, harvests, photos, and their files (`204`) | `edit_planting` |
| `GET /api/v1/garden-beds/:gardenBedId/units` | Units already used for planting quantities, to suggest | `view` |

Add a planting with a body like this (unknown fields are rejected):

```json
{
  "cropName": "Tomato",
  "variety": "Roma",
  "cropCategory": "fruiting",
  "plantingMethod": "transplant",
  "plantedAt": "2026-03-15T12:00:00.000Z",
  "initialQuantity": "6",
  "initialQuantityUnit": "plants",
  "notes": "Optional",
  "gridRow": 2,
  "gridColumn": 3
}
```

| Field | Required | Notes |
| --- | --- | --- |
| `cropName` | yes | 1 to 100 characters, whitespace trimmed |
| `variety` | no | Up to 100 characters. Empty is stored as none |
| `cropCategory` | yes | `leafy_green`, `fruiting`, or `root`. Decides which growth stages apply; see [Milestones](#milestones) |
| `plantingMethod` | yes | `seed` or `transplant`. A transplant can't be marked `sprouted` |
| `plantedAt` | yes | An ISO 8601 date-time with a time zone offset, such as `Z`. Its day can't be after today in the earliest time zone (UTC+14), so nobody's today is refused. The app refuses days after the person's own today |
| `initialQuantity` | yes | A string holding a number greater than 0 and at most 1,000,000, such as `"6"` or `"2.5"`, up to 20 characters. It's a string so the amount is stored exactly |
| `initialQuantityUnit` | yes | 1 to 50 characters, whitespace trimmed. Any unit is allowed; see [Units](data-model.md#units) |
| `notes` | no | Up to 2000 characters. Empty is stored as none |
| `gridRow`, `gridColumn` | yes | The planting's cell in the bed's grid, counted from 1 |

`PATCH` takes the same fields, sends only the ones to change and at least one. `variety: null` and `notes: null` clear them. `gridRow` and `gridColumn` are given together, to move the planting. `status: "completed"` finishes it and `status: "active"` reopens it. Repeating the current status succeeds without changing its timestamps. Finishing a planting reaches its `crop_completed` stage, and reopening removes it.

Stages and harvests limit some changes, each refused with `409` and nothing saved:

- A `cropCategory` or `plantingMethod` that doesn't allow a stage marked by hand that the planting has reached, such as `root` while it has `flowering`, or `transplant` while it has `sprouted`. The message names the stages to unmark first.
- A `plantedAt` on a later day than a stage marked by hand, or than the planting's first harvest ("A harvest was recorded on 2026-06-10, before that planting date."). A harvest on the new planting day is fine.

Harvest stages follow a new `cropCategory` instead of refusing it: `root` takes `continued_harvest` away, and a type that allows it reaches it again from the second harvest.

For bulk moves, `expectedPositions` must contain every unfinished planting and its original cell, from before arranging began. The API compares that snapshot under locks before writing any moves. A planting added, finished, deleted, or moved since then gives `409` and saves nothing; the client reloads and starts again.

Cells:

- Only unfinished plantings hold a cell. Finishing a planting frees its cell for the next crop; the finished planting keeps its cell as history. Reopening one needs its cell (or the one sent with it) to be free, and a finished planting can't be moved (`409` "Reopen the planting before moving it.").
- A cell must be inside the bed's grid (`400` "That spot is outside the bed's 3 by 4 grid.") and not hold another unfinished planting (`409` "That spot already has a planting."). If two callers ask for the same empty cell at once, one succeeds and the other gets `409`.
- Moving several at once checks only the result: every cell inside the grid, and no two unfinished plantings sharing one. So plantings can swap or go round in a circle. If anything doesn't fit, nothing changes: `400` for a cell outside the grid, and `409` for a shared cell, or a planting that has finished or isn't in this bed (the screen is out of date).

A planting comes back as all its fields, including `status`, `endedAt`, and the expected harvest and yield, which no endpoint sets yet. `initialQuantity` is a string. It includes `cropCategory` and `plantingMethod`. A single planting, and the answer to adding or changing one, also includes `capabilities`, the caller's capabilities on its garden, as beds do. A list doesn't repeat them.

The units endpoint answers like this:

```json
{
  "thisGarden": [{ "unit": "flats", "count": 12 }],
  "elsewhere": [{ "unit": "slips", "count": 3 }]
}
```

- `thisGarden` is the units used on plantings in the bed's garden. `elsewhere` is the units used in the owner's other gardens (the same organization's, or the same person's personal gardens) that the caller can see, leaving out any already in `thisGarden`. Units from gardens the caller can't see never appear.
- Spellings that differ only in case or surrounding spaces count as one unit, shown the way it was written most often. Each list is ordered most used first, then alphabetically, and holds at most 50.

Rules these endpoints enforce:

- A caller who can't see the garden gets `404`, the same as for a bed or planting that doesn't exist. A caller who can see it but lacks the capability gets `403`.
- Deleting a planting removes its photos and their Storage files, including uploads never attached. If Storage fails, the planting is kept and the delete can be retried.

Other responses: `400` for an invalid body, query, cursor, or id, and `401` for a missing or invalid access token.

### Planting photos

| Endpoint | What it does | Needs |
| --- | --- | --- |
| `POST /api/v1/plantings/:plantingId/photo-uploads` | Records a pending file and returns where to upload it (`201`) | `upload_photo` |
| `POST /api/v1/plantings/:plantingId/photos` | Checks the upload and attaches it to the planting (`201`) | `upload_photo` |
| `GET /api/v1/plantings/:plantingId/photos` | Lists the planting's photos with links to view them, oldest first | `view` |
| `DELETE /api/v1/photos/:photoId` | Deletes the photo and its file (`204`) | `edit_planting`, or having added the photo |

To add a photo:

1. Send `POST .../photo-uploads` with `filename` (1 to 255 characters), `mediaType` (`image/jpeg` or `image/png`), and `byteSize` (up to `PHOTO_MAX_BYTES`, 10 MB by default). The response is `{ "storedFileId": "…", "uploadUrl": "…" }`.
2. Send the file to `uploadUrl` with `PUT` and a matching `Content-Type`.
3. Send `POST .../photos` with `storedFileId` and an optional `caption` (up to 500 characters).

Rules these endpoints enforce:

- A caller who can't see the planting or photo gets `404`, the same as for one that doesn't exist. A caller who can see it but lacks the capability gets `403`.
- Only the person who started an upload can attach it, and only to the planting it was started for. Anyone else gets `404`.
- A planting has at most 50 photos of its own; attaching one more gets `409` "This planting already has 50 photos, the most it can have. Delete one to add another." Its observations' and harvests' photos don't count toward it (each of those has its own limit of 10). The check is made when attaching, not when starting an upload, since an upload doesn't say what it's for.
- Attaching a file that hasn't arrived gets `409`, and so does attaching one twice. A file whose size or type doesn't match what was promised gets `400`, and the file is removed.
- The API checks the declared type and size. It doesn't open the file to confirm it is really an image.
- View links last 15 minutes and aren't stored, so ask for the list again once one expires. `url` is `null` if Storage can't find the file.
- A pending upload that is never attached stays until its bed is deleted. Nothing removes them sooner yet.

### Growth observations

An observation is one time-stamped look at a planting: notes, measurements, photos, or any combination. Access comes from the planting's garden.

| Endpoint | What it does | Needs |
| --- | --- | --- |
| `POST /api/v1/plantings/:plantingId/observations` | Records an observation with its measurements and photos together (`201`), with the caller as `recordedByUserId` | `add_observation`, and `upload_photo` to include photos |
| `GET /api/v1/plantings/:plantingId/observations` | Lists the planting's observations, most recently observed first | `view` |
| `GET /api/v1/observations/:observationId` | One observation | `view` |
| `PATCH /api/v1/observations/:observationId` | Changes an observation's time, notes, or measurements | `edit_planting`, or having recorded it while holding `add_observation` |
| `DELETE /api/v1/observations/:observationId` | Deletes an observation, its measurements, its photos, and their files (`204`) | The same |

Record one with a body like this (unknown fields are rejected):

```json
{
  "observedAt": "2026-04-14T09:30:00.000Z",
  "notes": "Healthy growth",
  "measurements": [
    { "metricName": "height", "value": "18", "unit": "cm" },
    { "metricName": "leaf_count", "value": "11", "unit": "count" }
  ],
  "photos": [{ "storedFileId": "3f1c…", "caption": "Top view" }]
}
```

| Field | Required | Notes |
| --- | --- | --- |
| `observedAt` | yes | An ISO 8601 date-time with a time zone offset. Not in the future (5 minutes are allowed for a phone's clock), and not before the planting's date |
| `notes` | no | Up to 2000 characters. Empty is stored as none |
| `measurements` | no | Up to 20. Defaults to none |
| `measurements[].metricName` | yes | 1 to 100 characters, whitespace trimmed. Any metric is allowed, but each only once per observation, ignoring case |
| `measurements[].value` | yes | A string holding a number of 0 or more, such as `"18"` or `"4.25"`, up to 20 characters, stored exactly. With the unit `count` (any case), a whole number |
| `measurements[].unit` | yes | 1 to 50 characters, whitespace trimmed. Standard and custom units are both allowed; see [Units](data-model.md#units) |
| `photos` | no | Up to 10. Defaults to none |
| `photos[].storedFileId` | yes | A file already uploaded for this planting (see below). Each file only once |
| `photos[].caption` | no | 1 to 500 characters, whitespace trimmed |

An observation needs notes, a measurement, or a photo.

To include photos, upload each file first with steps 1 and 2 of [Planting photos](#planting-photos) (`POST /plantings/:plantingId/photo-uploads`, then `PUT` the file), then send their `storedFileId`s here instead of step 3. A file can be attached once, to the planting or to one observation.

An observation comes back as `id`, `plantingId`, `observedAt`, `notes`, `recordedByUserId`, `createdAt`, `updatedAt`, `measurements`, each `{ "id", "metricName", "value", "unit" }`, with the common ones first in the order height, width, stem width, leaf count, flower count, fruit count (ignoring case), then the rest by name, and `photos`, each `{ "id", "caption", "createdAt", "mediaType", "uploadedByUserId", "url" }`, oldest first. `url` is a view link that lasts 15 minutes, or `null` if Storage can't find the file. Recording or changing one answers with the same shape. The list is `{ "items": [...], "nextCursor": "..." | null }` with `?limit=` (1 to 100, default 20) and `?cursor=`.

Rules these endpoints enforce:

- A caller who can't see the planting or observation gets `404`, the same as for one that doesn't exist. A caller who can see it but lacks `add_observation`, or `upload_photo` when sending photos, gets `403`. Access is checked first, so the other rules reveal nothing about a hidden planting.
- A planting's date is a calendar day, stored at noon UTC, so "before the planting's date" means before that day began in the earliest time zone (UTC+14). An observation from the morning of the planting day is accepted.
- Photos follow the same rules as planting photos: only the person who started an upload can attach it, and only on the planting it was started for (anyone else gets `404`); a file that hasn't arrived, or is already attached, gets `409`; a file that doesn't match its declared size or type gets `400` and is removed.
- The observation, its measurements and its photos are saved together or not at all.
- Changing one takes any of `observedAt`, `notes`, and `measurements`, with at least one; unknown fields, including `photos`, are rejected. Each follows the same rules as when recording. `notes: null` (or empty text) clears them, and `measurements` replaces them all, so `[]` removes them. The observation must still hold notes, a measurement, or a photo afterwards, or it's `400` "Add notes, a measurement, or a photo" and nothing changes. Photos aren't added to an observation already recorded; each is deleted through `DELETE /photos/:photoId`. `recordedByUserId` stays whoever recorded it. The answer is the observation, the same shape as above.
- There is no capability of its own for changing or deleting an observation. It follows the rule for harvests and photos: anyone with `edit_planting` can fix any observation, and whoever recorded one can fix their own while they can still add observations. Anyone else who can see it gets `403`.
- An observation's photos don't appear in `GET /plantings/:plantingId/photos`. `DELETE /photos/:photoId` deletes them, with the same rule as planting photos. Deleting the planting, bed or garden removes their files.

Other responses: `400` for an invalid body, query, cursor, or id, with a message naming each invalid field (for example `measurements.0.value`), and `401` for a missing or invalid access token.

### Milestones

A milestone is a growth stage a planting has reached, from `planted` through `crop_completed`. The stages, which crop categories they apply to, and which are reached automatically are in [data-model.md](data-model.md#14-milestone). Access comes from the planting's garden.

| Endpoint | What it does | Needs |
| --- | --- | --- |
| `GET /api/v1/plantings/:plantingId/milestones` | The stages that apply to the planting, in order, each with its milestone if reached, and the one to celebrate | `view` |
| `POST /api/v1/plantings/:plantingId/milestones` | Marks a stage reached (`201`), with the caller as `recordedByUserId` | `add_milestone` |
| `DELETE /api/v1/milestones/:milestoneId` | Unmarks a stage marked by hand, and every later stage marked by hand (`204`) | `add_milestone` |
| `POST /api/v1/plantings/:plantingId/milestone-views` | Records that the caller has seen all the planting's milestones (`204`). Repeating it changes nothing | `view` |

Mark a stage with a body like this (unknown fields are rejected):

```json
{ "stage": "true_leaves", "reachedAt": "2026-04-02T15:00:00.000Z" }
```

| Field | Required | Notes |
| --- | --- | --- |
| `stage` | yes | `sprouted`, `true_leaves`, `growing`, `flowering`, or `fruiting`: the stages marked by hand |
| `reachedAt` | yes | An ISO 8601 date-time with a time zone offset. Not in the future (5 minutes are allowed for a phone's clock), not before the planting's date, and between the dates of the stages around it that the planting has reached |

The list answers like this:

```json
{
  "stages": [
    {
      "stage": "planted",
      "markedByHand": false,
      "milestone": { "id": "…", "stage": "planted", "reachedAt": "…", "recordedByUserId": "…", "createdAt": "…" }
    },
    { "stage": "sprouted", "markedByHand": true, "milestone": null }
  ],
  "celebrate": { "id": "…", "stage": "true_leaves", "reachedAt": "…", "recordedByUserId": "…", "createdAt": "…" }
}
```

- `stages` holds only the stages that apply to the planting's category and method, in stage order. `milestone` is `null` for a stage not reached.
- `celebrate` is the planting's latest milestone, in stage order, if the caller hasn't seen it, or `null`. A stage filled in below one they've seen, as after a crop type change, isn't celebrated. The app shows its message, then calls `milestone-views` so it doesn't show again. Reading the list doesn't record a view by itself.
- Marking a stage also marks the stages leading up to it that the planting hasn't reached and that apply to it, with the same `reachedAt`, all in one transaction. It answers with the stage's own milestone, and records all of them as seen by the caller, who sees the stage's message straight away. Everyone else is celebrated on the stage marked, the latest.

Rules these endpoints enforce:

- A caller who can't see the planting or milestone gets `404`, the same as for one that doesn't exist. A caller who can see it but lacks `add_milestone` gets `403`. Access is checked first, so the other rules reveal nothing about a hidden planting.
- A stage that doesn't apply to the planting gets `400` (for example "Flowering doesn't apply to root crops." or "A transplant doesn't sprout."), and so does a stage reached automatically ("First harvest is reached by recording a harvest.").
- A stage already reached gets `409`. If two callers mark the same stage at once, one succeeds and the other gets `409`.
- A `reachedAt` in the future or before the planting's date gets `400`, as for observations. So does one before the stage before it that the planting reached (or after the one after it), naming that stage: "Invalid milestone details: reachedAt: Can't be before True leaves (reached 2026-04-02)". Nothing is saved, including the stages leading up to it. The planting's day counts as starting in the earliest time zone (UTC+14), so a stage marked on the morning of the planting day is accepted.
- Unmarking a stage reached automatically gets `409`, such as "Planted is reached when the planting is added. It can't be unmarked." Unmarking deletes the milestone, every later milestone marked by hand, and who has seen them. Stages reached automatically, such as `crop_completed`, stay. Once the planting has reached `first_harvest`, unmarking a stage gets `409` "Fruiting can't be unmarked once the planting has been harvested. Delete its harvests first."
- Completed plantings keep their milestones and can still have them marked and unmarked.
- Finishing a planting reaches `crop_completed`, dated its `endedAt` and recorded by whoever finished it, and reopening it removes the stage. Adding a planting reaches `planted`, which moves with its `plantedAt`.
- `first_harvest` and `continued_harvest` follow the planting's [harvests](#harvests): the earliest harvest reaches `first_harvest`, dated by it and recorded by whoever recorded it, and the second reaches `continued_harvest` where it applies. Recording, re-dating, or deleting a harvest keeps them in step in the same transaction, so they move to the new first and second harvests, or go when there are too few. A stage that moves keeps its milestone, so it isn't celebrated again. While the planting has harvests, the stages leading up to `first_harvest` that it hasn't reached are marked too, as marking a stage does, dated by the first harvest: when `first_harvest` is reached, and when a crop type change brings in stages (a harvested leafy green becoming a fruiting crop gets `flowering` and `fruiting`), since they couldn't be marked by hand between stages already reached. If the first harvest is dated before the last stage reached ahead of them, they're dated by that stage instead, so they stay in order. They stay if the harvest is later re-dated or deleted. Only `first_harvest` is celebrated.

Other responses: `400` for an invalid body or id, and `401` for a missing or invalid access token.

### Harvests

A harvest is one harvesting event for a planting: the day, how much was collected, and optionally where it went, notes, and photos. A planting can be harvested any number of times, and a harvest doesn't end it. Access comes from the planting's garden.

| Endpoint | What it does | Needs |
| --- | --- | --- |
| `POST /api/v1/plantings/:plantingId/harvests` | Records a harvest with its photos together (`201`), with the caller as `recordedByUserId` | `add_harvest`, and `upload_photo` to include photos |
| `GET /api/v1/plantings/:plantingId/harvests` | Lists the planting's harvests, most recently harvested first | `view` |
| `GET /api/v1/harvests/:harvestId` | One harvest | `view` |
| `PATCH /api/v1/harvests/:harvestId` | Changes a harvest's date, amount, unit, destination, or notes | `edit_planting`, or having recorded it while holding `add_harvest` |
| `DELETE /api/v1/harvests/:harvestId` | Deletes a harvest, its photos, and their files (`204`) | The same |

There is no capability of its own for changing a harvest. It follows the rule for photos: anyone who can edit plantings can fix any harvest, and whoever recorded one can fix their own while they can still record harvests.

Record one with a body like this (unknown fields are rejected):

```json
{
  "harvestedAt": "2026-06-10T12:00:00.000Z",
  "yieldQuantity": "3",
  "yieldUnit": "lb",
  "destination": "Cafeteria",
  "notes": "First pick",
  "photos": [{ "storedFileId": "3f1c…", "caption": "Full basket" }]
}
```

| Field | Required | Notes |
| --- | --- | --- |
| `harvestedAt` | yes | An ISO 8601 date-time with a time zone offset. Its day is the harvest's date: the app sends noon UTC, as for `plantedAt`. Not after today in the earliest time zone (UTC+14), and not before the planting's day |
| `yieldQuantity` | yes | A string holding a number greater than 0 and at most 1,000,000, such as `"3"` or `"2.5"`, up to 20 characters, stored exactly |
| `yieldUnit` | yes | 1 to 50 characters, whitespace trimmed. Standard and custom units are both allowed; see [Units](data-model.md#units) |
| `destination` | no | Where the harvest went, such as `"Cafeteria"` or `"Donated"`. Free text, up to 100 characters. Empty is stored as none. The app offers common ones as suggestions |
| `notes` | no | Up to 2000 characters. Empty is stored as none |
| `photos` | no | Up to 10. Defaults to none. The same shape and rules as an observation's `photos` |

To include photos, upload each file first with steps 1 and 2 of [Planting photos](#planting-photos), then send their `storedFileId`s here. A file can be attached once, to the planting, to one observation, or to one harvest.

`PATCH` sends only the fields to change, and at least one: `harvestedAt`, `yieldQuantity`, `yieldUnit`, `destination`, and `notes`, with the same rules as when recording. `destination: null` and `notes: null` clear them. It can't change `photos`, the planting, or who recorded it: delete a photo with `DELETE /photos/:photoId`, and record a new harvest to add one.

A harvest comes back as `id`, `plantingId`, `harvestedAt`, `yieldQuantity`, `yieldUnit`, `destination`, `notes`, `recordedByUserId`, `createdAt`, `updatedAt`, and `photos`, each `{ "id", "caption", "createdAt", "mediaType", "uploadedByUserId", "url" }`, oldest first. `url` is a view link that lasts 15 minutes, or `null` if Storage can't find the file. Recording or changing one answers with the same shape. The list is `{ "items": [...], "nextCursor": "..." | null }` with `?limit=` (1 to 100, default 20) and `?cursor=`.

Rules these endpoints enforce:

- A caller who can't see the planting or harvest gets `404`, the same as for one that doesn't exist. A caller who can see it but lacks `add_harvest`, or `upload_photo` when sending photos, gets `403`. Access is checked first, so the other rules reveal nothing about a hidden planting.
- A finished (`completed`) planting can still be harvested, since the last pick is often recorded after the crop is marked finished.
- Photos follow the same rules as an observation's photos: only the person who started an upload can attach it, and only on the planting it was started for (anyone else gets `404`); a file that hasn't arrived, or is already attached, gets `409`; a file that doesn't match its declared size or type gets `400` and is removed.
- The harvest and its photos are saved together or not at all.
- A caller who can see a harvest but may not change it gets `403` for `PATCH` and `DELETE`. Someone who recorded a harvest and then lost `add_harvest` (a role change or garden override) can no longer change it, unless they have `edit_planting`.
- A changed date must still be on or after the planting's day. A change that breaks any rule changes nothing.
- Recording a harvest, changing its date, or deleting one keeps the planting's `first_harvest` and `continued_harvest` [milestones](#milestones) in step, in the same transaction. The first harvest also marks the growth stages leading up to it. Stage order never refuses a harvest.
- Deleting a harvest removes its photos and their Storage files. If Storage fails, the harvest is kept and the delete can be retried. The planting and its other harvests aren't touched.
- A harvest's photos don't appear in `GET /plantings/:plantingId/photos`. `DELETE /photos/:photoId` deletes them, with the same rule as planting photos. Deleting the planting, bed or garden removes the harvests and their files.

Other responses: `400` for an invalid body, query, cursor, or id, with a message naming each invalid field (for example `yieldQuantity`), and `401` for a missing or invalid access token.

#### Yield comparison

- `GET /api/v1/plantings/:plantingId/yield` returns `{ unit, units, baselineUnits, current }`. It
  shows the planting's recorded total for one unit. Pass `?unit=` to select from `units`, which lists
  choices compatible with at least one recorded harvest. `baselineUnits` lists the units compatible
  with the selected unit. With no harvests, `unit` and `current.quantity` are null and both lists
  are empty.
- `GET /api/v1/plantings/:plantingId/yield/history` takes the usual `limit` and `cursor`. It returns
  `{ items, nextCursor }`, most recently planted first. Each item has `id`, `cropName`, `variety`,
  `plantedAt`, `gardenName`, and `bedName`. Eligible plantings were planted on an earlier date,
  have at least one recorded harvest regardless of status, and have the same trimmed
  case-insensitive crop name.
  The baseline garden must be one the caller can see in their garden lists. Public gardens reached
  only by link or QR code do not appear as historical choices.
- `POST /api/v1/plantings/:plantingId/yield/comparison` calculates a comparison without writing any
  records. Send `{ unit, baseline }`. The baseline is either
  `{ "kind": "manual", "quantity": "2.5", "unit": "kg" }` or
  `{ "kind": "historical", "plantingId": "<uuid>" }`. The manual quantity follows harvest amount
  validation. The response is `{ unit, current, baseline, difference }`, where the signed
  `difference` is current minus baseline as a decimal string.

Each amount is `{ quantity, excludedCount }`. Standard units are converted within the weight and
length groups in [Units](data-model.md#units). Count and custom units match only an identical
trimmed spelling. `excludedCount` counts recorded harvests omitted because their units are
incompatible with the selected unit. Decimals are calculated in PostgreSQL; the stored amounts
and units are unchanged.

All routes require permission to view the current planting. Historical comparisons recheck
eligibility and access for the baseline. An invalid input or comparison without compatible
harvests on either side returns `400`. An unavailable current planting or historical selection
returns `404`. Missing or invalid authentication returns `401`.

### Members, invites, and garden access

These endpoints let the people who run an organization decide who belongs to it and which gardens they can reach. Each requires authentication and uses a capability, not a role name: `manage_members` for members and invites, `manage_permissions` for garden access. Every response to a caller who isn't an `active` member says `404`, as if the organization didn't exist. An `active` member without the capability gets `403`.

**Roles are fixed.** Every organization, standard or educational, uses Manager, Contributor, and Viewer. Each role has a rank (Manager 3, Contributor 2, Viewer 1), and the **owner** is above every rank:

- You can only change, remove, reinstate, or set garden access for people whose role is **below** yours. People of the same rank can't touch each other, so a Manager can't change another Manager. Nobody can change their own membership.
- You can only give a role, in a role change, an invite, or garden access, **up to your own** rank. So a Manager can promote someone to Manager.
- The owner can't be changed or removed, and can't leave until they transfer ownership.

> **Overruled (2026-11-10):** the rule that an organization always keeps one member with `manage_members` is gone; the owner replaces it. The Member role is gone too: its members became Contributors (standard) or Viewers (educational).

Collections return `{ "items": [...], "nextCursor": "..." | null }` and take `?limit=` (1 to 100, default 20) and `?cursor=`. The exception is a garden's overrides, which are returned in one page (`nextCursor` is always `null`) because there are never more than the organization has members.

| Endpoint | What it does | Capability |
| --- | --- | --- |
| `GET /api/v1/organizations/:organizationId/members` | Lists members that aren't removed, oldest first, each with `isOwner` and `canChange` (whether the caller may change them). `?status=removed` lists removed members instead, so one can be reinstated; people who deleted their account are left out | `manage_members` |
| `PATCH /api/v1/organization-members/:membershipId` | Body `{ "roleId" }` changes the role, or `{ "status": "active" }` reinstates a removed member (`409` if they deleted their account). Exactly one of the two | `manage_members` |
| `DELETE /api/v1/organization-members/:membershipId` | Removes the member (`204`) and deletes their garden overrides | `manage_members` |
| `POST /api/v1/organizations/:organizationId/invites` | Creates an invite (`201`) | `manage_members` |
| `GET /api/v1/organizations/:organizationId/invites` | Lists the organization's working invites, newest first. `?status=all` adds the revoked, expired, and used-up ones. Class invites are listed with their class | `manage_members` |
| `GET /api/v1/organizations/:organizationId/roles` | Lists the fixed roles, highest rank first: `{ id, name, description, membership, accessLevel, assignable }`. `membership`: a member can hold it. `accessLevel`: it can be given on one garden (Viewer and Contributor). `assignable`: the caller may give it. Not paged | `manage_members` or `manage_permissions` |
| `DELETE /api/v1/organization-invites/:inviteId` | Revokes the invite (`204`). A class's invite is revoked through its class instead, and is `404` here | `manage_members` |
| `POST /api/v1/organization-invites/lookup` | Body `{ "token" }` shows what an invite is for, without joining. Takes an organization's code or a class's | Signed in, with a working code |
| `POST /api/v1/organization-invites/redeem` | Body `{ "token" }` joins the organization, or with a class code the class (`201`), or answers for someone already in it (`200`) | Signed in, with a working code |
| `DELETE /api/v1/organizations/:organizationId/membership` | The caller leaves the organization (`204`) and their garden overrides are deleted | An `active` member who isn't the owner |
| `POST /api/v1/organizations/:organizationId/transfer-ownership` | Body `{ "membershipId" }` makes that active member the owner, and gives them the top role. The old owner keeps their role | The owner |
| `GET /api/v1/gardens/:gardenId/permissions` | Lists the overrides on an organization garden | `manage_permissions` |
| `PUT /api/v1/gardens/:gardenId/permissions/:membershipId` | Body `{ "roleId" }` gives the member that role on this garden, or `null` for no access, replacing any earlier override | `manage_permissions` |
| `DELETE /api/v1/gardens/:gardenId/permissions/:membershipId` | Removes the override (`204`) | `manage_permissions` |
| `GET /api/v1/gardens/:gardenId/role-access` | What each role gets on this garden: `{ roleId, roleName, override, canChange }`, where `override` is null for the role's usual access, or `{ accessRoleId, accessRoleName }` with null ids for no access. One page | `manage_permissions` |
| `PUT /api/v1/gardens/:gardenId/role-access/:roleId` | Body `{ "accessRoleId" }` makes everyone holding the role act as Viewer or Contributor on this garden, or `null` for no access | `manage_permissions` |
| `DELETE /api/v1/gardens/:gardenId/role-access/:roleId` | The role goes back to its usual access (`204`) | `manage_permissions` |

Create an invite with a body like this (unknown fields are rejected):

```json
{ "roleId": "…", "expiresIn": "7d", "maxUses": 10 }
```

| Field | Required | Notes |
| --- | --- | --- |
| `roleId` | yes | Manager, Contributor, or Viewer, at or below the caller's rank |
| `expiresIn` | no | `1d`, `7d`, `30d`, or `never`. Defaults to `7d` |
| `maxUses` | no | Whole number, at least 1. Omit for unlimited |

The response includes a 10-character `token` that can be shared as a link or typed as a code.

Rules these endpoints enforce:

- Changing the owner, or yourself, is a `403`, and so is changing someone at or above your rank or giving a role above it.
- Roles for a membership or invite must be Manager, Contributor, or Viewer, otherwise `400`. A garden override for a person, or for a role, can only be Viewer, Contributor, or `null` for no access.
- Reinstating a removed member is a `409` if the member limit is reached (invited and active members both count), or if the member isn't removed.
- A garden override only applies to an organization garden and an active member of that organization. Personal gardens, and gardens that don't exist, are `404`.
- On one garden, a person's own override comes first, then their role's default there, then their role. The owner always has everything. The app calls a role override the role's **default access** on that garden, because it applies to everyone holding the role, including people who join later, unless they have their own override.
- Membership changes and garden overrides lock the organization for the duration of the request, so two changes can't race each other.

Role changes, removals, reinstatements, and joining all return the membership as `{ id, organizationId, userId, status, roleId, roleName }`.

#### Joining with an invite

The code goes in the request body, not the address, because hosts often log addresses and a code is a secret. Spaces, dashes, and lowercase are accepted, so a typed code doesn't need to be neat.

Both kinds of code go to the same two endpoints, so the app needs only one place to type a code. The answer's `kind` says which it is. Looking up an organization's invite answers like this:

```json
{
  "kind": "organization",
  "organizationId": "…",
  "organizationName": "Garden Club",
  "organizationType": "standard",
  "logoUrl": null,
  "roleName": "Contributor",
  "roleCanViewGardens": true,
  "alreadyMember": false
}
```

A class's invite answers like this instead. `alreadyMember` means already in the class, as a student or an educator:

```json
{
  "kind": "classroom",
  "organizationId": "…",
  "organizationName": "Maple Street Garden Club",
  "classroomId": "…",
  "classroomName": "Biology",
  "sectionLabel": "Period 2",
  "color": "green",
  "logoUrl": null,
  "educators": [{ "firstName": "Maya", "lastName": "Lopez" }],
  "alreadyMember": false
}
```

Joining answers with the organization membership, `{ "kind": "organization", id, organizationId, userId, status, roleId, roleName }`, or with the place in the class, `{ "kind": "classroom", "organizationId", "classroomId", "role" }`.

Rules these endpoints enforce:

- A code that doesn't exist, or that has expired, been revoked, or been used up, gets `404` "This invite isn't valid or has expired." The answer is the same for all of them, so guessing can't tell them apart.
- A full organization gets `409` "This organization has reached its member limit." `invited` and `active` members both count.
- Someone already an `active` member stays as they are, and the invite isn't used up. A lookup says `alreadyMember: true`, even if the organization is full.
- There is one membership per person, so someone who left or was removed gets their old one back, with the invite's role and without their old garden overrides. A ban doesn't exist yet: a removed member can rejoin with any working invite. A manager can also reinstate someone who left on their own, because the two aren't told apart.
- Joins lock the organization, so two people can't take the last seat or an invite's last use.
- **Rate limit:** an account gets 10 wrong codes a minute, shared between both endpoints, and then `429` until the minute is over. Only a `404` uses up a try, so someone joining normally isn't limited. A try counts from when a request starts until it's answered, so more than 10 requests sent at the same moment can get `429` even with a good code. That's far beyond a double tap, and it's what stops guesses sent all at once from getting past the limit. The count is kept in the database, so it holds however many copies of the API are running.
- The owner can't leave: `409`. They have to transfer ownership first. An owner who is the only member can't leave at all, because organizations can't be deleted yet.
- `logoUrl` is a short-lived link to view the organization's logo, or `null` when it has none, for both kinds of code. It's shown before joining, so anyone holding a working code sees the logo (but not the banner).
- `roleCanViewGardens` says whether the invite's role can view gardens. Every built-in role can, so it's true today.
- **Class codes** make the person a `student` of the class. They only work for an `active` member of the class's organization, and never join anyone to it: anyone else, including someone only `invited` or removed, gets `403` "Join *organization name* before joining this class." An archived class gets `409` "This class is archived." Neither uses up a try, because the code is right. Someone already in the class stays as they are, as a student or an educator, and the code isn't used up.

#### Invite links

A shared invite holds this link, built by the mobile app (`mobile/src/features/organizations/invite-link.ts`), along with the typed code for apps that don't make the link tappable:

```text
harvesttracker-d6ht://invites/<token>
```

- Shared links can outlive app versions, so this format must not change. A test locks it.
- The link opens the route `invites/[token]`, which asks the person to confirm. Opening a link never joins by itself.
- Someone signed out is asked to sign in first, then brought back to the invite.

Other responses: `400` for an invalid body or query (the message names each invalid field), an invalid id (a short message), or an invalid cursor. `401` for a missing or invalid access token. `404` for an unknown membership, invite, or garden, and for callers who aren't active members of the organization that owns it: they get the same message either way. `409` for the conflicts above.

### Classrooms

Classes in an educational organization. A class groups people (its **educators** and **students**) and the organization's gardens it uses. It never changes anyone's access to a garden: that still comes from organization roles and garden overrides (see [Members, invites, and garden access](#members-invites-and-garden-access)). Every endpoint requires authentication.

Who can do what:

- **Managers** (`manage_classrooms`, and the owner) create and delete classes, choose their educators, and choose their gardens. They can also do everything an educator can, in every class.
- **A class's educators** edit it, archive it or bring it back, and add and remove its students. An educator acts as one only while their organization role has `teach_classes` (Manager or Contributor), so moving a teacher to Viewer takes effect on their next request.
- **People who can teach** (`teach_classes`) can see every class: its details, educators, and gardens, but not its students.
- **Students** see their own active classes, with their educators and gardens, and nothing else.
- Anyone else, including a Viewer in no class, is told a class doesn't exist (`404` "Classroom not found."), the same as for one that doesn't.

| Endpoint | What it does | Who |
| --- | --- | --- |
| `POST /api/v1/organizations/:organizationId/classrooms` | Creates a class (`201`). The caller becomes its first educator. `409` in a standard organization | Managers |
| `GET /api/v1/organizations/:organizationId/classrooms?scope=` | Lists classes, oldest first, in pages. `mine` (the default): active classes the caller is in. `all`: every active class. `archived`: every archived class | `mine`: any member. `all` and `archived`: `teach_classes`, otherwise `403` |
| `GET /api/v1/classrooms/:classroomId` | One class, with `actions` | Anyone who can see it |
| `PATCH /api/v1/classrooms/:classroomId` | Changes any of `name`, `sectionLabel`, `description`, `color`, `status` (`active` or `archived`). At least one; `null` clears the section or description | Its educators, Managers |
| `DELETE /api/v1/classrooms/:classroomId` | Deletes the class, its memberships, its garden list, and its activities with their submissions (`204`). Garden records stay | Managers |
| `GET /api/v1/classrooms/:classroomId/members?role=` | The class's `educator`s or `student`s, oldest first, in pages: `{ id, organizationMembershipId, userId, firstName, lastName, role }` | Educators: anyone who can see the class. Students: its educators and Managers |
| `GET /api/v1/classrooms/:classroomId/candidates?role=` | Active members of the organization who aren't in the class, for choosing people to add: `{ organizationMembershipId, userId, firstName, lastName, roleName }`. For `educator`, only those who can teach | Whoever may add that role |
| `POST /api/v1/classrooms/:classroomId/members` | Body `{ "role", "organizationMembershipIds": [...] }` (1 to 100) adds people (`201`, `{ "added": n }`). People already in the class are skipped | Students: its educators, Managers. Educators: Managers |
| `DELETE /api/v1/classroom-members/:classroomMembershipId` | Takes the person out of the class (`204`) | A student: its educators, Managers. An educator: Managers |
| `GET /api/v1/classrooms/:classroomId/gardens` | The class's gardens that the caller can view, by name, in one page: `{ id, name, description }`. Its educators and Managers also get `studentsWhoCantRecord`: how many of its students can't add observations there | Anyone who can see the class |
| `POST /api/v1/classrooms/:classroomId/gardens` | Body `{ "gardenIds": [...] }` (1 to 100) adds gardens of the class's organization (`204`). Gardens already on the class are skipped | Managers |
| `DELETE /api/v1/classrooms/:classroomId/gardens/:gardenId` | Takes the garden off the class (`204`) | Managers |
| `POST /api/v1/classrooms/:classroomId/invites` | Creates a code for joining as a student (`201`). Body `{ "expiresIn"?, "maxUses"? }`, with the same rules as an organization's invite but no role. `409` for an archived class | Its educators, Managers |
| `GET /api/v1/classrooms/:classroomId/invites` | The class's working codes, newest first, in pages; `?status=all` adds the revoked, expired, and used-up ones: `{ id, classroomId, token, expiresAt, maxUses, useCount, revokedAt, createdByUserId, createdAt }` | Its educators, Managers |
| `DELETE /api/v1/classrooms/:classroomId/invites/:inviteId` | Revokes one of the class's codes (`204`). Any other invite is `404` | Its educators, Managers |

A class looks like this. `myRole` is the caller's place in it (`educator`, `student`, or `null`), and `actions` lists what the caller may do (`edit`, `archive`, `delete`, `view_students`, `manage_students`, `manage_educators`, `manage_gardens`, `manage_activities`). The list endpoint returns the same, without `actions`.

```json
{
  "id": "…",
  "organizationId": "…",
  "name": "Biology",
  "sectionLabel": "Period 2",
  "description": null,
  "color": "green",
  "status": "active",
  "archivedAt": null,
  "createdAt": "…",
  "updatedAt": "…",
  "educators": [{ "userId": "…", "firstName": "Maya", "lastName": "Lopez" }],
  "studentCount": 24,
  "myRole": "educator",
  "actions": ["edit", "archive", "view_students", "manage_students"]
}
```

| Field | Rule |
| --- | --- |
| `name` | Required on create, 1 to 100 characters |
| `sectionLabel` | Optional, 1 to 50 characters, such as "Period 2" |
| `description` | Optional, up to 500 characters |
| `color` | One of `green`, `teal`, `blue`, `indigo`, `plum`, `rose`, `amber`, `slate`. Defaults to `green` |

Rules these endpoints enforce:

- Only active members of the class's organization can be added, otherwise `404` "Member not found.". Educators must be able to teach, otherwise `400`.
- Only the organization's own gardens can be added, otherwise `404` "Garden not found.". That includes personal gardens.
- Adding members locks the organization, so nobody is added to a class while being removed from it.
- Removing someone from the organization, or their leaving, takes them out of all its classes. Coming back doesn't put them back.
- Students don't see archived classes. Archiving keeps a class's members and gardens.
- Members can also join a class themselves with a code from its educators. Codes are redeemed like an organization's; see [Joining with an invite](#joining-with-an-invite).

### Classroom activities

Work a class's educators set its students, such as "Measure the tomatoes in Bed A by Friday". An activity goes to **every student in the class**, including students who join later; there's no choosing students one by one. It can be about one of the class's gardens, or one bed or planting in one, and lists the evidence a student must submit. Every endpoint requires authentication.

Who can do what:

- **The class's educators and Managers** (the class's `manage_activities` action, which goes with `edit`) create, change, publish, close, archive, and delete activities, see drafts and archived ones, and see who has submitted. An educator acts as one only while their role has `teach_classes`, as for the class itself.
- **Everyone else who can see the class** (its students while it's active, and other teachers) sees its `published` and `closed` activities, and nothing else. A draft or archived activity is `404` "Activity not found." for them, the same as one that doesn't exist.
- Anyone who can't see the class gets `404` "Activity not found." (or "Classroom not found." on the class's own routes).

| Endpoint | What it does | Who |
| --- | --- | --- |
| `POST /api/v1/classrooms/:classroomId/activities` | Creates an activity (`201`), as a draft unless `status` is `published`. `409` in an archived class | Its educators, Managers |
| `GET /api/v1/classrooms/:classroomId/activities?when=` | Lists one part of a class's activities, in pages. `upcoming` (the default): published ones not yet due, soonest first, with drafts for educators and Managers. `overdue`: published ones past their due date, most recently due first. `past`: closed ones, most recently due first. `archived`: archived ones, soonest due first | `upcoming`, `overdue`, `past`: anyone who can see the class. `archived`: its educators and Managers, otherwise `403` |
| `GET /api/v1/activities/:activityId` | One activity, with `actions` | As above |
| `PATCH /api/v1/activities/:activityId` | Changes any of `title`, `instructions`, `dueAt`, `link`, `requirements`, `status`. At least one | Its educators, Managers |
| `DELETE /api/v1/activities/:activityId` | Deletes a draft and its requirements (`204`). Anything else is `409`: archive it instead | Its educators, Managers |
| `GET /api/v1/activities/:activityId/participation` | Who has submitted (below). `Cache-Control: no-store` | Its educators, Managers; `403` for students and other teachers |

Create one with a body like this (unknown fields are rejected):

```json
{
  "title": "Measure the tomatoes",
  "instructions": "Measure the height of each plant from the soil.",
  "dueAt": "2026-12-04T15:00:00.000Z",
  "link": { "kind": "bed", "id": "…" },
  "requirements": [
    { "requirementType": "measurement", "metricName": "height", "expectedUnit": "cm", "minimumCount": 3 },
    { "requirementType": "photo", "minimumCount": 1, "instructions": "One from above" }
  ],
  "status": "draft"
}
```

| Field | Required | Notes |
| --- | --- | --- |
| `title` | yes | 1 to 100 characters, whitespace trimmed |
| `instructions` | yes | 1 to 4000 characters, whitespace trimmed |
| `dueAt` | yes | An ISO 8601 date-time with a time zone offset. Can't have passed when it's set (5 minutes are allowed for a phone's clock) |
| `link` | no | `{ "kind": "garden" \| "bed" \| "planting", "id" }`, or `null` for none. It must be one of the class's gardens, or a bed or planting in one, that the caller can view; otherwise `404` "That bed isn't in one of this class's gardens." (and the same for a garden or planting), whether or not it exists |
| `requirements` | no | Up to 10, kept in order. Defaults to none. `PATCH` replaces the whole list |
| `requirements[].requirementType` | yes | `observation`, `measurement`, or `photo` |
| `requirements[].metricName` | for a measurement | 1 to 100 characters: what is measured. Only on a measurement |
| `requirements[].expectedUnit` | no | 1 to 50 characters. Only on a measurement; without it any unit counts |
| `requirements[].minimumCount` | no | Whole number from 1 to 50. Defaults to 1. How many observations, photos, or measurements of the metric a student must include (see [data-model.md](data-model.md#22-activity-requirement)) |
| `requirements[].instructions` | no | 1 to 500 characters, a note for students |
| `status` | no | `draft` (the default) or `published` on create |

An activity has at most one requirement of each kind, and one measurement per metric (ignoring case); a repeat is `400`, naming it ("requirements.1: There is already a photo requirement").

**Statuses.** `draft` → `published` → `closed` ↔ `published` (reopen), and `published` or `closed` → `archived` → `closed` (brought back). Any other move is `409` ("A draft activity can't be made closed."). Students see `published` and `closed` ones; `closed` means no new work. Archiving hides it from students and keeps everything.

- Publishing a draft needs at least one requirement and a due date that hasn't passed, otherwise `409`. `publishedAt` is set the first time and kept after.
- Reopening a closed activity is allowed after its due date, since late work is accepted.
- Once any student has started a submission, `requirements` and `link` can't change (`409`), so work already begun is never judged against different rules. The title, instructions, and due date still can. Educators and Managers get `hasSubmissions` to know.
- An archived activity must be brought back before anything else changes (`409`).
- While the class is archived, its activities can't be created or changed (`409`), but can still be read.
- Deleting the linked garden, bed, or planting keeps the activity and drops the link. Taking a garden off the class keeps links to it.

An activity looks like this. `link` names what it's about, with the garden it's in, and `canView` says whether the caller can open it, since a class gives nobody access to its gardens. `actions` lists what the caller may do: `edit`, `publish`, `close`, `reopen`, `archive`, `unarchive`, `delete`, `view_participation` (empty for students). The list returns the same without `actions` and `hasSubmissions`, plus where students stand on each: for the class's educators and Managers, `participation` (the `counts` of [Participation](#participation), or `null` for a draft); for a student of the class, `myStatus` (their own `submitted`, `late`, `missing`, or `pending`) and `hasDraft`. Other teachers get neither.

```json
{
  "id": "…",
  "classroomId": "…",
  "title": "Measure the tomatoes",
  "instructions": "Measure the height of each plant from the soil.",
  "dueAt": "2026-12-04T15:00:00.000Z",
  "status": "published",
  "publishedAt": "2026-11-28T10:00:00.000Z",
  "createdByUserId": "…",
  "createdAt": "…",
  "updatedAt": "…",
  "link": {
    "kind": "bed",
    "gardenId": "…",
    "gardenName": "School garden",
    "gardenBedId": "…",
    "bedName": "Bed A",
    "plantingId": null,
    "cropName": null,
    "variety": null,
    "canView": true
  },
  "requirements": [
    { "id": "…", "requirementType": "measurement", "metricName": "height", "expectedUnit": "cm", "minimumCount": 3, "instructions": null }
  ],
  "actions": ["view_participation", "edit", "close", "archive"],
  "hasSubmissions": false
}
```

#### Participation

`GET /activities/:activityId/participation` answers like this, for a published, closed, or archived activity (`409` for a draft):

```json
{
  "activityId": "…",
  "dueAt": "2026-12-04T15:00:00.000Z",
  "counts": { "students": 2, "submitted": 1, "late": 0, "missing": 0, "pending": 1 },
  "students": [
    { "userId": "…", "firstName": "Stu", "lastName": "Adams", "status": "submitted", "submissionId": "…", "version": 1, "submittedAt": "…" },
    { "userId": "…", "firstName": "Sam", "lastName": "Baker", "status": "pending", "submissionId": null, "version": null, "submittedAt": null }
  ]
}
```

- `students` is the class's current students (an active organization membership and a `student` place in the class), by last then first name. Someone who left the class or the organization drops out, and someone who joins appears, so only the selected class's students and work ever show.
- Each status comes from the student's latest submitted version, not stored: `submitted` on or before `dueAt`, `late` after it, and with none, `missing` once `dueAt` has passed or `pending` before. Drafts and withdrawn versions don't count, so withdrawing the latest falls back to the one before.
- It's worked out on every request, so it follows new and changed submissions at once.
- Students hand in work through [Activity submissions](#activity-submissions).

Other responses: `400` for an invalid body, query, cursor, or id (the message names each invalid field), and `401` for a missing or invalid access token.

### Activity submissions

A student's work on an activity is kept in **versions**. A student starts a version as a draft about one planting, includes their own observations of it and attaches photos, then hands it in. Handing in again later starts a new version; earlier ones are kept. Withdrawn work can instead be turned back into a draft and handed in again as the same version. Educators see each student's latest handed-in version. See [data-model.md](data-model.md#24-activity-submission).

Who can do what:

- **The class's students** start, change, hand in, withdraw, reopen, and discard their own versions, on `published` activities. A `closed` activity takes no new work: nothing can be started, changed, handed in, withdrawn, or reopened, but a draft can still be discarded.
- **The class's educators and Managers** (`manage_activities`) see versions that have been handed in (`submitted`), and each student's history. They never see drafts or withdrawn versions.
- Anyone else, including other students of the class, gets `404` "Submission not found.", the same as for one that doesn't exist.

| Endpoint | What it does | Who |
| --- | --- | --- |
| `POST /api/v1/activities/:activityId/submissions` | Starts a draft version (`201`) with body `{ "plantingId" }`. `403` for anyone who isn't a student of the class, `409` if the activity is closed or the student already has a draft | The class's students |
| `GET /api/v1/activities/:activityId/my-submission` | `{ "status", "submission" }`: the caller's status (as in Participation) and their newest version, draft or not, or `null` before they start. `Cache-Control: no-store` | The class's students; `403` for others who can see the activity |
| `GET /api/v1/activities/:activityId/students/:studentUserId/submissions` | `{ "items": [{ "id", "version", "submittedAt", "late" }] }`: the student's handed-in versions, newest first. `404` if they aren't a current student of the class | Its educators, Managers; `403` for others |
| `GET /api/v1/submissions/:submissionId` | One version (below). `Cache-Control: no-store` | Its student; its educators and Managers once handed in |
| `PATCH /api/v1/submissions/:submissionId` | Changes a draft's `plantingId` or `observationIds` (at least one). `observationIds` replaces the whole list | Its student |
| `DELETE /api/v1/submissions/:submissionId` | Discards a draft (`204`). Anything else is `409` | Its student |
| `POST /api/v1/submissions/:submissionId/submit` | Hands in a draft that meets every requirement | Its student |
| `POST /api/v1/submissions/:submissionId/withdraw` | Takes back a handed-in version | Its student |
| `POST /api/v1/submissions/:submissionId/reopen` | Turns the newest withdrawn version back into a draft | Its student |
| `POST /api/v1/submissions/:submissionId/evidence-uploads` | Records a pending photo and returns where to upload it (`201`) | Its student, on a draft |
| `POST /api/v1/submissions/:submissionId/evidence` | Checks the upload and attaches it (`201`) | Its student, on a draft |
| `DELETE /api/v1/submissions/:submissionId/evidence/:storedFileId` | Takes a photo off a draft | Its student, on a draft |

Changing a draft, or its evidence, is `403` for an educator who can see it and `409` once it has been handed in ("This version has been handed in. Start a new version to change it.").

**The planting.** It must be one the activity is about: its linked planting; a planting in its linked bed or garden; or, when it has no link, a planting in one of the class's gardens. The student must be able to see it. Otherwise `404` "That planting isn't one this activity is about.", whether or not it exists. Changing a draft's planting takes out its observations, unless `observationIds` are sent with it. If the planting is deleted, the version keeps everything else with `planting: null`, and a draft must choose another planting before more observations are included or it's handed in (`409`).

**Observations.** Up to 50, each only once, and only the student's own observations (`recordedByUserId`) of the version's planting; anything else is `400` naming it ("observationIds.0: Choose one of your own observations of this planting"). An observation isn't copied: it stays part of the planting's history, and deleting it takes it out of the submission. A student records new observations the usual way, through [Growth observations](#growth-observations), which needs `add_observation` on the garden.

**Photos (evidence).** Up to 10 on a version, for work that isn't a garden record, such as a photo of a worksheet. They follow the steps of [Planting photos](#planting-photos): `POST .../evidence-uploads` with `filename`, `mediaType` (`image/jpeg` or `image/png`), and `byteSize`, then `PUT` the file to `uploadUrl`, then `POST .../evidence` with `storedFileId` and an optional `caption` (1 to 500 characters). Only the student who started an upload can attach it, and only to the version it was started for (anyone else gets `404`). A file that hasn't arrived, or is already attached, gets `409`; one that doesn't match its declared size or type gets `400` and is removed.

**Handing in.** Every requirement must be met, counted as in [data-model.md](data-model.md#22-activity-requirement): observations included; measurements of the metric (ignoring case, and in `expectedUnit` when set) across them; and photos across them and the evidence together. Otherwise `400` saying what's still needed ("This work doesn't meet the activity's requirements yet. Still needed: 2 more height measurements in cm, 1 more photo."). After the due date it's accepted and marked `late`.

**New versions.** Once a version is handed in or withdrawn, `POST .../submissions` starts the next one from it: its evidence, and its observations if the planting is the same. A student has at most one draft at a time. Withdrawing a version (`status: "withdrawn"`) means the student stands on their previous handed-in one, if any. `POST .../reopen` turns the student's newest version, once withdrawn, back into a draft with the same version number and contents, and clears its `submittedAt`; educators stop seeing it until it's handed in again. It's `409` if the version isn't withdrawn ("Only withdrawn work can be turned back into a draft."), isn't the newest ("Only your newest version can be turned back into a draft."), or the activity is closed, and `403` for an educator. Discarding a draft deletes it, and any photo file no other version has.

**Locks.** Once a student has started a version, the activity's requirements and link can't change (see [Classroom activities](#classroom-activities)).

A version looks like this. `late` is `null` until it's handed in. `planting.canView` says whether the caller can open the planting; the observations, measurements, and photos included are shown to the class's educators and Managers through the submission even when they can't. `requirements` says how far the version goes toward each. `actions` lists what the student may do: `edit`, `submit`, `discard` on a draft; `withdraw` on a handed-in version; `reopen` on their newest version once withdrawn; `start_new_version` on their newest version once it isn't a draft. It's empty for educators. View links last 15 minutes, and `url` is `null` if Storage can't find the file.

```json
{
  "id": "…",
  "activityId": "…",
  "classroomId": "…",
  "version": 1,
  "status": "submitted",
  "submittedAt": "2026-12-03T15:00:00.000Z",
  "late": false,
  "createdAt": "…",
  "updatedAt": "…",
  "student": { "userId": "…", "firstName": "Stu", "lastName": "Adams" },
  "planting": {
    "plantingId": "…", "cropName": "Tomato", "variety": "Roma",
    "gardenBedId": "…", "bedName": "Bed A", "gardenId": "…", "gardenName": "School garden",
    "canView": true
  },
  "observations": [
    {
      "id": "…", "plantingId": "…", "observedAt": "…", "notes": "Growing well", "recordedByUserId": "…",
      "measurements": [{ "id": "…", "metricName": "height", "value": "18", "unit": "cm" }],
      "photos": [{ "id": "…", "caption": null, "createdAt": "…", "mediaType": "image/jpeg", "uploadedByUserId": "…", "url": "…" }]
    }
  ],
  "evidence": [
    { "storedFileId": "…", "evidenceKind": "photo", "caption": "Worksheet", "mediaType": "image/png", "createdAt": "…", "url": "…" }
  ],
  "requirements": [
    { "requirementId": "…", "requirementType": "measurement", "metricName": "height", "expectedUnit": "cm", "minimumCount": 2, "count": 2, "met": true }
  ],
  "actions": ["withdraw", "start_new_version"]
}
```

Deleting the class deletes its activities, their versions, and the students' photo files.

Other responses: `400` for an invalid body or id (the message names each invalid field), and `401` for a missing or invalid access token.

## Authentication and authorization

1. The client signs in through Supabase Auth and persists the returned session securely.
2. Protected requests send only the short-lived access token as a bearer token. Refresh tokens stay in the client's session store.
3. Backend middleware (`requireAuth`) verifies the token's signature against the project's public signing key and attaches the user's identity to the request as `req.user`. Missing, malformed, invalid, and expired tokens all get the same `401`. If Supabase can't be reached to fetch the signing key, the request gets `503` instead, because the token may still be valid. Services then check ownership, active membership, roles, and permissions.
4. Database constraints (foreign keys, unique constraints) back up these checks.

Every `/api/v1` route requires a valid token by default: `requireAuth` runs in front of the whole prefix. A route that must be public is registered before it in `app.ts`, on purpose, and listed here. There are no public `/api/v1` routes yet.

Authentication answers _who_ the caller is; ownership, organization, and classroom checks answer _what_ they may do. A valid token alone never grants access to a record.

The backend connects to PostgreSQL through Drizzle with database credentials, which **bypass Row Level Security** — so the API's authorization checks are the real enforcement for application data. RLS should still be enabled on every table, with no client-facing policies, so the public Supabase key can't read or write application data directly.

## File interface

1. The client sends the file's metadata, purpose, and parent record to the API.
2. The API validates and authorizes the request, creates a pending file record, and returns a short-lived signed upload URL.
3. The client uploads the file directly to Storage.
4. The API verifies the upload completed before linking the file to its record.

Downloads go through the same authorization check and return a fresh short-lived signed URL. Buckets are private, and signed URLs are never stored.

Initial allowed formats: JPEG and PNG for photos and evidence, PDF for classroom materials. Size limits are set in backend configuration.

## Import and export

Harvest reports export one garden at a time. Personal garden owners and organization garden
viewers can export gardens from their garden lists. Public access by link alone does not grant
report access. Any signed-in user can import a new personal garden. Replacing an existing listed
garden requires `edit_garden`. Gardens outside report scope return `404`. Listed viewers without
`edit_garden` get `403` for a replacement. Successful responses use `Cache-Control: no-store`.

| Endpoint | Input and result |
| --- | --- |
| `GET /api/v1/reports/harvests/access` | `gardenId`. Returns `{ gardenName, canReplace }`. |
| `GET /api/v1/reports/harvests/export` | `gardenId`, `format` (`csv` or `xlsx`), and inclusive `from` and `to` planting dates (`YYYY-MM-DD`). Returns a spreadsheet attachment named `harvests-{from}-{to}.{format}`. |
| `POST /api/v1/reports/harvests/import/preview` | `mode=new` or `mode=replace`, `format`, and `gardenId` when replacing. Send the raw spreadsheet body. Returns validation and estimated removals without writing. |
| `POST /api/v1/reports/harvests/import/commit` | Same workbook and query as preview, plus the preview's `confirmation` token when replacing. Revalidates permissions, workbook, and replacement snapshot before writing. |

Reports go through the authenticated API as temporary file content, with `text/csv` or
`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`. A workbook can contain up
to 1,000 plantings, 1,000 beds, and 4 MiB of data. Spreadsheet width, XLSX expansion and total
record limits can also reject oversized reports. An oversized export fails with guidance to
narrow the range.

CSV is UTF-8. XLSX has one worksheet. The first row contains the garden name, the second contains
the inclusive Date Planted Range, and the third contains the planting column titles. The planting
section contains one row per planting within that range.

| Column | Meaning |
| --- | --- |
| Planting ID | Stable planting UUID used to retain the matching planting on replacement. Blank creates a planting. |
| Season/Year | Northern Hemisphere calendar season and year from Date Planted, such as Spring 2025. Winter is December–February, Spring March–May, Summer June–August, and Fall September–November. |
| Date Planted | Planting date (`YYYY-MM-DD`). |
| Crop Name, Variety | Labels for the planting. |
| Crop Type | Fruiting, Root, or Leafy Greens. |
| Started From | Seed or Transplant. |
| Quantity, Quantity Unit | Initial positive planting quantity and its unit. |
| Bed Name, Bed ID | Match the planting to a row in the Beds section. Use a unique Bed Name when Bed ID is blank. |
| Bed Spot | Grid row letter and column number, such as A1. |
| Status, Date Finished | Planned, Active, or Completed. Completed requires Date Finished (`YYYY-MM-DD`). |
| Harvest, Harvest Unit, Harvest Date | Earliest harvest by date, then creation time and ID. Quantity is a positive decimal and the unit is stored as entered. All three cells are blank when there is no harvest. |
| Harvest 2, Harvest 2 Unit, Harvest 2 Date… | Fruiting plantings include all later harvests, earliest first. Export adds groups through the highest harvest count among the rows. |

After the plantings, a row containing only Beds starts the bed section. The next row contains
Bed ID, Bed Name, Bed Description, Bed Rows, and Bed Columns. Every bed is included, even when
empty. Rows and columns are positive integers within the supported garden grid size.

Import validates the whole spreadsheet. Every populated harvest group requires quantity, unit,
and date. Each unfinished bed spot belongs to a single planting. New gardens start private with
the workbook's name and fresh bed and planting IDs. Replacement retains the target garden's ID,
name, settings, ownership, and permissions. Bed and planting IDs match only within the
target garden. Unmatched rows create records with fresh IDs. Matching harvests preserve their
existing record and attachments. Retained plantings keep observations, planting photos, and
compatible milestone history. Omitted beds, plantings, and harvests are removed, including
attachments of removed records. The report date range only filters exports. Replacement covers
the entire target garden and removes records absent from the workbook.

Both import endpoints return:

```text
{
  gardenName,
  gardenId: string | null,
  incoming: { beds, plantings, harvests },
  removed: { beds, plantings, harvests, observations, photos },
  errors: [{ row, field, message }],
  confirmation: string | null
}
```

A valid replacement preview supplies a confirmation token bound to the workbook bytes, caller,
target garden and previewed record state. Missing or stale confirmation on commit returns `409`.
Validation failures return row errors and make no changes. The garden ID is populated after a
successful commit. Unreadable spreadsheets return `400`, oversized uploads `413`, and mismatched
content types `415`.

## Statistics

All five `/api/v1/statistics` endpoints require authentication and return `Cache-Control: no-store`.
Statistics cover the gardens the caller can see in a list, the same as `GET /api/v1/gardens`: their
own personal gardens, and organization gardens where their role or override has `view` (or that they
own the organization of). Other people's public gardens, which are reached only by link, and their
records are excluded. Records are included by garden, not by the person who recorded them. Explicit
garden or planting ids outside this scope return `404`.

### Selector endpoints

| Endpoint | Items |
| --- | --- |
| `GET /api/v1/statistics/gardens` | `{ id, label, detail }`, the gardens in scope ordered by id. `detail` is the organization's name for an organization garden, `null` for a personal one |
| `GET /api/v1/statistics/crops` | `{ id, label }`, crop names grouped by trimmed lowercase spelling, ordered by that spelling |
| `GET /api/v1/statistics/plantings` | `{ id, label, crop, gardenId, plantedAt, cropName, variety, gardenName, bedName }`, newest planting first, then id descending |

Each returns `{ items, nextCursor }`, takes `limit` (1-100, default 20), opaque `cursor`, and optional
`q` (up to 100 characters, a literal case-insensitive substring search). `gardenId` optionally restricts
crops and plantings; `crop` restricts plantings by trimmed case-insensitive name. Varieties and planting
batches remain distinct. A planting's `label` reads crop, variety in brackets, bed, then garden
("Basil (Genovese), Bed A, Back yard"), and the parts come separately so the app can lay them out.
Choices include completed plantings and are independent of the chart period. Cursors are bound to
selector kind, selection, and search; changing filters starts a new page sequence.

### Chart endpoints

- `GET /api/v1/statistics/growth` retrieves the latest compatible observation measurement per planting
  and date bucket. Requires `plantingIds`, one to three plantings of a single crop.
- `GET /api/v1/statistics/harvests` retrieves bucket totals and their running sum. Omit `plantingIds`
  for all plantings matching the garden and crop scope, or specify one to three.

| Query | Meaning |
| --- | --- |
| `from`, `to` | Required inclusive `YYYY-MM-DD` calendar dates, 1-366 days; the end cannot be after today in `timeZone` |
| `timeZone` | IANA time zone, default `UTC` |
| `gardenId` | Optional UUID of an owned garden |
| `crop` | Optional crop name; matched after trimming and lowercasing |
| `plantingIds` | Optional comma-separated unique UUIDs, maximum three; required for growth |
| `metric` | Growth measurement name, up to 100 characters; defaults to height when available, otherwise alphabetical |
| `unit` | Output unit, up to 50 characters. Harvests default to the most frequently recorded weight unit across all history in the selected scope (alphabetical ties), independent of the requested period. Growth retains kg for weight, cm for length, otherwise most used |

Selected plantings must match the requested garden and crop (`400` after ownership checks).
Invalid dates, time zones, identifiers, duplicate/excess planting ids, cursors, and unavailable metric
or unit selections return `400`. Hidden ids return `404`; missing or invalid authentication returns
`401`, unavailable authentication dependencies `503`, unexpected failures a generic `500`.

The shared response contract is `shared/statistics.d.ts`:

```text
{
  kind, filters, bucket: "day" | "week", metric: string | null, unit: string | null,
  metrics: [{ id, label }], units: string[],
  series: [{ id, label, points: [{ date, endDate, value, cumulative?, count,
    observedAt?, observationId? }], latest: string | null, change: string | null }],
  total: string, recordCount: number, excludedCount: number,
  plantings: [{ id, canAddHarvest: boolean, canAddObservation: boolean }]
}
```

`plantings` has one entry for each planting asked for in `plantingIds` (empty without it): whether
the caller's access to its garden has `add_harvest` and `add_observation`, so the app offers to
record only where it would be allowed. Statistics include organization gardens the caller can only
view.

`filters` echoes the effective date range, time zone, selection, metric, and unit. Values, cumulative
quantities, changes and totals are decimal strings. The API performs conversion, subtraction and sums
using PostgreSQL numeric arithmetic, never floating-point chart coordinates. Values stored on records
are not modified. Summary `total` applies to harvests; growth uses each series' `latest` and `change`.
A growth series with fewer than two points has `change: null`. No measurements yields no unit/series;
no matching events in the period yields empty growth points or zero-filled harvest buckets.

Periods through 90 days use daily buckets; longer periods use weekly buckets. **Weeks begin Sunday.**
First and last harvest buckets are clipped to the requested range. Harvest dates are calendar days,
extracted in UTC from the stored noon-UTC date, never shifted into another day by the viewer's zone.
Observation timestamps are assigned to dates in the requested time zone, including DST boundaries.

Growth chooses the latest measurement of the selected metric and compatible unit in each planting's
bucket, breaking ties by observation id then measurement id descending. Points retain their actual
observation timestamps and are ordered chronologically. `count` is the number of compatible measurements
in that bucket. Missing measurements are not zero-filled, averaged, or carried forward. `recordCount`
counts compatible source measurements, not just displayed points. Growth metric/unit choices come from
all recorded history of the selected plantings, so a new range does not remove the selection.

Harvest points contain the bucket quantity in `value`, in-period running total in `cumulative`, and
compatible event count in `count`. Empty buckets have zero values/counts. Earlier harvests are excluded
from the running total. Harvests support **weights only** (`g`, `kg`, `oz`, `lb`). Heads, bunches,
other count units, and unsupported units never contribute points or totals and cannot be selected as
output units (`400`). The default is the most frequently recorded weight unit across the selection's
entire harvest history, with alphabetical ties; changing the date range does not change that default.
All other weight units are converted to it using PostgreSQL numeric arithmetic. An explicit supported
weight unit overrides the default. If no weights have ever been recorded, `unit` is null and `units`
and `series` are empty; `excludedCount` still counts non-weight harvests in the requested period.

The mobile app requests one planting per harvest graph, so each planting has its own default and
weight-unit selector. It shows one planting's graph at a time, initially the newest matching planting;
use the searchable planting selector (including Load more) to switch plantings. The endpoint retains support for
combined garden/crop selections for API clients; in that case frequency is counted across that scope.

Standard conversion groups: length (`mm`, `cm`, `m`, `in`, `ft`) and weight (`g`, `kg`, `oz`, `lb`).
Standard spellings ignore case and surrounding spaces. For growth measurements, custom/count units combine only with an
identical trimmed spelling: items are not bunches, heads are not weight, and `count` is not plants.
The selected output unit includes only compatible records; `excludedCount` reports the number of
otherwise matching records in the requested period using other units. Choosing an unavailable
conversion is `400`, rather than silently mixing incompatible dimensions.

The service owns one read-only repeatable-read transaction per response; repositories receive its
executor. Period queries use the existing observation and harvest time indexes and never truncate
records to a history endpoint's page size.
