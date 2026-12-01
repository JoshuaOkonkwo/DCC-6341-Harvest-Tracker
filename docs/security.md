# Security & Privacy

How Harvest Tracker authenticates users, authorizes access, and handles data. The architecture this builds on is in [architecture.md](architecture.md); the request and error contract is in [api.md](api.md).

## 1. Authentication

- **Provider:** Supabase Auth handles sign-up, sign-in, sign-out, password hashing, and sessions.
- **Client keys:** the mobile app holds only the Supabase URL, the **publishable** key, and the API's base URL. All three are public by design — anything prefixed `EXPO_PUBLIC_` ships inside the app.
- **Secret keys:** the Supabase secret (service-role) key and database credentials bypass Row Level Security. They exist only in backend configuration — never in `mobile/`, the repo, or an API response.
- **Token verification:** every protected API request carries the user's access token as a bearer token. Backend middleware verifies it with Supabase before any handler runs; requests without a valid token get `401`.
- **Failed sign-in:** errors are generic ("Invalid email or password") and never reveal whether the email exists.
- **Deleting an account** asks for the password again, checked by the API through Supabase Auth, and allows 5 wrong passwords per account in 15 minutes. It soft-deletes the login, which ends its sessions. Access tokens already issued stay valid until they expire (about an hour), because the API checks tokens locally against Supabase's signing key; accepted, since the app signs out straight after. See [api.md](api.md#delete-your-account).

## 2. Authorization

All authorization is enforced in the Express API. The mobile app may hide actions a user can't take, but that is only for usability — the API must reject unauthorized requests on its own.

### Personal resources

A personal garden, and everything in it, is accessible only to its owner. No one else — including managers of any organization — can read or modify it.

### Organization resources

Access to organization gardens is decided by roles and capabilities, defined in [data-model.md](data-model.md#part-2-roles-and-permissions):

- Each membership has one fixed role (Manager, Contributor, or Viewer, in every kind of organization), and each role is a preset of capabilities (`view`, `add_harvest`, `manage_members`, …). Users choose roles rather than toggling individual actions, keeping permissions simple to configure.
- Each organization has an **owner** with every capability, who can't be removed and must transfer ownership before leaving.
- Roles have ranks. You can only change, remove, or set access for people and roles below your rank, and only give roles up to it.
- On one garden, a member's own override comes first, then their role's default access there, then their role. Either override can mean no access. Bed and planting overrides aren't built.
- The full precedence is the [authorization rule](data-model.md#authorization-rule).
- Only roles with `manage_members` can see and change memberships, roles, and invites. Organization settings such as the member limit take `manage_organization`, and creating gardens takes `create_garden`. Only roles with `manage_permissions` can see and change which gardens a member can access. `manage_roles` is kept for custom roles, which don't exist yet.
- Editing or deleting a garden itself takes `edit_garden`, following the same rule, so an override can change it. Deleting a garden also deletes everything under it, including the stored photo files, so it asks for confirmation in the app. (Overruled 2026-11-10: this used to go by role name and ignore overrides.)
- A garden is private by default. A **public** garden can be viewed by anyone signed in who has its link or a bed's QR code, but not changed, and it is never listed for them. That includes a personal garden's photos, which can reveal a location, so the owner decides when to share.
- Only `active` memberships grant access. Removing a member or changing their role takes effect on their next request. Their past records stay attributed to them but grant no further access.

### Classrooms

A class groups people and gardens; it never gives anyone access to a garden. Access still comes only from organization roles and garden overrides, so a student who should record in a class's garden needs a role or an override that allows it.

- A class's students, and later their work, are visible only to the class's educators and to Managers. Other teachers can see a class's details, educators, and gardens, but not its students.
- Only a class's educators and Managers create and change its activities and see who has submitted. Its students, and other teachers, see only published and closed activities; drafts and archived ones are `404` for them. An activity can only point at the class's own gardens, ones the educator can see, and pointing at one gives nobody access to it.
- An educator acts as one only while their organization role can teach, checked on every request.
- Leaving or being removed from an organization takes a person out of all its classes.
- A class code only lets an `active` member of the class's organization join it, as a student. It never joins anyone to the organization, and it gives no garden access. Only the people who may add the class's students can make, see, or revoke its codes.

### Discussion board

- Every `active` member of an organization reads its board; anyone else gets `404` for the board and for its posts and replies.
- Writing posts and replies takes `post_discussion` (Managers and Contributors). Only an author edits their own post or reply. An author deletes their own, and `moderate_discussion` (Managers) deletes anyone's.
- A post can link only to a planting, observation, or harvest in one of the organization's gardens that the poster can see; any other link gets the same `400`, so private records aren't revealed. A link gives nobody access: a reader who can't see the record's garden gets it locked, without its name, and it doesn't open.
- Photos follow the planting photo rules, kept in a folder of their own so an upload can't be reused as anything else.
- Each person can write 10 posts and replies a minute, kept in the database.

### Hiding private resources

When a caller requests a resource they can't see, the API returns `404`, not `403`, so it never confirms that a private record exists. `403` is reserved for resources the caller can see but can't modify (see [api.md](api.md#errors)).

### Row Level Security

The backend reaches PostgreSQL through Drizzle with database credentials that bypass RLS, so RLS does **not** enforce the rules above — the API does. RLS is still enabled on every table with no client-facing policies, so the publishable key can't read or write application data directly.

## 3. Data handling and privacy

- **Minimal personal data:** the app stores a user's email (in Supabase Auth) and first and last name (in `PROFILE`). Collect nothing else unless a feature needs it.
- **Files:** photos and classroom files live in private Storage buckets. Photos can reveal a home location, so they are only ever served through short-lived signed URLs issued by the API after an authorization check. Signed URLs are never stored.
- **Secrets:** `.env` files are never committed. Deployed secrets live in the host's environment configuration (Render, EAS), and the database URL CI uses for migrations lives in a GitHub Environment restricted to `main`. Any secret that is accidentally committed must be rotated immediately — deleting it from the repo doesn't remove it from git history.

## 4. Input validation and errors

- The API validates all input with `zod`, regardless of any validation in the app. Client-side checks are for usability, not security.
- Error responses never include stack traces, SQL, or internal details. Unexpected errors return a generic `500` message and are logged server-side.
- The database backs up critical rules with constraints — unique memberships, foreign keys, and check constraints such as "exactly one owner per garden" — so they hold even if application code has a bug.

## 5. Abuse prevention

- **Invite tokens** are random and unguessable, never derived from names or ids. An invite stops working once it expires, is revoked, or reaches its maximum number of uses.
- **Before joining**, a working code shows its organization's name, type, and logo (and for a class code, the class and its educators' names), so the person can tell it's the right one. Nothing else about the organization, such as its banner, members, or gardens, is shown until they join.
- **Rate limiting:** Supabase Auth rate-limits sign-in and sign-up. The discussion board allows each person 10 posts and replies a minute. API endpoints that are open to guessing need their own rate limiting in the backend. Looking up and redeeming invites share a limit of 10 wrong codes a minute per account, kept in the database (see [api.md](api.md#joining-with-an-invite)). It's per account, so someone with many accounts gets more tries; Supabase's sign-up limits and the codes' length make that an accepted risk for now.
- **Invite links** use a custom URL scheme, which any app could also claim, so another app could receive a link and its code. An invite's expiry, use limit, and revocation limit the damage. Verified `https` links would close this, once there's a hosted domain.
