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
| `409` | The request conflicts with current state (duplicate membership, member limit reached, removing the last manager) |
| `500` | Unexpected server error — the message is always the generic `"Internal server error"` and details are only logged |
| `503` | A service the API depends on (e.g. Supabase Auth while checking a token) couldn't be reached. Safe to retry; the message is the same generic one as `500` |

Returning `404` for resources the caller can't see avoids revealing that private records exist. Messages may name invalid fields but must never reveal private data.

Requests are validated with `zod`. Mutations reject unknown fields.

## Route organization

Routes are RESTful and resource-oriented: plural nouns and standard HTTP methods — `GET` reads, `POST` creates or starts an operation, `PATCH` updates selected fields, and `DELETE` removes or archives a resource. Nest paths only for a real parent-child relationship (e.g. a bed's plantings), not to mirror the whole data model.

Expected route groups:

- `/me` — the authenticated user's profile and dashboard
- `/organizations` — organizations, membership, roles, and invites
- `/classrooms` — classrooms, activities, and submissions
- `/gardens` and `/garden-beds` — gardens, beds, plantings, observations, milestones, and harvests
- `/files` — signed file transfers
- `/reports` — imports and exports

Example routes:

```text
GET   /api/v1/me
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

### Create an organization

`POST /api/v1/organizations`

Creates an organization. The caller becomes an `active` member with the built-in `Manager` role, in the same database transaction, so an organization is never left without a manager. Requires authentication.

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
| `name` | yes | 1 to 100 characters, whitespace trimmed |
| `organizationType` | yes | `standard` or `educational` |
| `description` | no | Up to 500 characters |
| `isPublic` | no | Defaults to `false` |
| `memberLimit` | no | Whole number, at least 1. Omit for no limit |

Responses:

- `201`: the created organization
- `400`: invalid body or unknown fields. The message names each invalid field
- `401`: missing or invalid access token

### Update an organization

`PATCH /api/v1/organizations/:organizationId`

Changes an organization's settings. Only an `active` member with the `Manager` role can do this. Requires authentication. Send only the fields to change, and at least one (unknown fields are rejected).

```json
{
  "name": "Garden Club",
  "description": "Optional",
  "isPublic": true,
  "memberLimit": 25,
  "organizationType": "educational"
}
```

| Field | Notes |
| --- | --- |
| `name` | 1 to 100 characters, whitespace trimmed |
| `description` | Up to 500 characters. `null` clears it |
| `isPublic` | `true` or `false` |
| `memberLimit` | Whole number, at least 1. `null` removes the limit. Can't be lower than the number of `invited` and `active` members |
| `organizationType` | `standard` or `educational`. A standard organization can be changed to educational, but an educational one can't be changed back |

Responses:

- `200`: the updated organization
- `400`: invalid id or body, unknown fields, or an empty body. The message names each invalid field
- `401`: missing or invalid access token
- `403`: the caller is a member but not a manager
- `404`: the organization doesn't exist, or the caller isn't a member
- `409`: the member limit is lower than the current number of invited and active members, or an educational organization was changed back to standard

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

- **Formats:** CSV and XLSX for both import and export.
- **Imports** are previewed with row- and field-level errors before anything is written. They're all-or-nothing: if any row is invalid, nothing is imported and the errors are reported. Rows that duplicate existing records are skipped and reported.
- **Exports** apply normal access rules and include an explicit date range and units.
