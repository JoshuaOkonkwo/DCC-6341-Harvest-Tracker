# Harvest Tracker Data Model

The schema for Harvest Tracker: every table, its columns, relationships, and constraints, plus the authorization rule that ties roles to garden records.

---

## Conventions

```text
Tables          UPPER_SNAKE_CASE in docs, snake_case singular in SQL (garden_bed)
Columns         snake_case
Primary keys    id (uuid)
Foreign keys    <referenced_table>_id         (garden_bed_id, growth_observation_id)
User FKs        <role>_user_id -> PROFILE     (created_by_user_id, student_user_id)
Timestamps      *_at, timestamptz
Booleans        is_*
Lifecycle       status, lowercase text values listed per table
```

- Names are never identifiers, because they change and are not unique. This matters most for `GARDEN_BED`, whose QR codes must keep working after edits.
- Users are managed by Supabase Auth. `PROFILE.id` equals `auth.users.id`, and every `*_user_id` column references `PROFILE`. Email stays in `auth.users`.
- Mutable records have `created_at` and `updated_at`. Append-only records (measurements, stored files, permission rows) have only `created_at`.

### Relationship Notation

```text
A --- verb === B      1:N
```

- **Cardinality** (`1:1`, `1:N`, `M:N`) is the maximum number of entities on each side.
- **Participation:** `===` is total (every row on that side must participate), and `---` is partial.
- An **associative entity** resolves an M:N relationship that stores its own data.
- An **exclusive arc** means a row references exactly one of several possible parents through mutually exclusive nullable FKs. It is used by `GARDEN` (owner) and `PHOTO` (parent record).

Each relationship is listed once, in the section of the table that holds the foreign key.

---

## High-Level Structure

```text
PROFILE ─────────────┐                 ORGANIZATION ──> ORGANIZATION_INVITE
  │                  │                   │        │
  │ optionally owns  │ member of         │        └── has (educational only) ──> CLASSROOM
  v                  v                   │                                         │
GARDEN <──── ORGANIZATION_MEMBERSHIP ────┘ optionally owns                         ├──> CLASSROOM_MEMBERSHIP
  │                  │      └──────────────────────────────────────────────────────┘    (org member in a class)
  │ contains         └── has role ──> RESOURCE_ROLE ──> CAPABILITY                  ├──> CLASSROOM_GARDEN ──> GARDEN (grouping only)
  v                                                                                 ├──> CLASSROOM_ACTIVITY
GARDEN_BED                                                                          │      ├──> ACTIVITY_REQUIREMENT
  │                                                                                 │      └──> ACTIVITY_SUBMISSION (versions)
  │ contains                                                                        │
  v                                                                                 └──> CLASSROOM_FILE
PLANTING
  ├──> GROWTH_OBSERVATION ──> OBSERVATION_MEASUREMENT
  ├──> MILESTONE ──> MILESTONE_VIEW
  ├──> HARVEST
  └──> PHOTO (also on observations and harvests) ──> STORED_FILE

ORGANIZATION ──> DISCUSSION_POST ──> DISCUSSION_REPLY
                   ├──> DISCUSSION_POST_PHOTO ──> STORED_FILE
                   └──> DISCUSSION_POST_LINK ──> PLANTING | GROWTH_OBSERVATION | HARVEST
```

The model has four parts:

1. **Users and organizations** — who people are, which groups and classrooms they belong to, and how they join.
2. **Roles and permissions** — what members may do, and where.
3. **Garden** — the agricultural records.
4. **Classroom** — teaching features layered on top of garden records.
5. **Discussion** — each organization's discussion board: posts, replies, photos, and links to garden records.

---

## Part 1: Users and Organizations

### 1. Profile

App-side user record, one per Supabase Auth user.

```text
PROFILE
--------------------------------
id                           -> auth.users.id
first_name
last_name

created_at
updated_at
```

A database trigger on `auth.users` creates the profile in the same transaction as the Auth user, using the `first_name` and `last_name` the app passes as user metadata at sign-up. Sign-up fails if either name is missing or blank. Later reads and updates go through the API. `POST /api/v1/me` is an idempotent fallback that creates the profile only if it's missing, and never overwrites one (see [api.md](api.md#create-your-profile-if-missing)).

#### Deleting an account

Deleting an account ([api.md](api.md#delete-your-account)) anonymizes rather than removes, so nothing that points at the profile breaks:

- **`PROFILE`:** stays, with the name set to "Deleted" "user".
- **`auth.users`:** soft-deleted by Supabase Auth. The row stays (so the profile's foreign key holds), its email is scrambled, and its sessions end.
- **Personal gardens** (`GARDEN.owner_user_id`): deleted, with their beds, plantings, observations, milestones, harvests, photos, and stored files.
- **`ORGANIZATION_MEMBERSHIP`:** each one set to `removed`, as leaving does. Its `GARDEN_PERMISSION` rows and class places (`CLASSROOM_MEMBERSHIP`) are deleted.
- **Everything else** the person made in organizations (gardens, beds, plantings, observations, milestones, harvests, photos, invites, classes, activities, submissions) stays, credited to the "Deleted user" profile.
- Someone who owns an organization can't delete their account until they transfer it.

---

### 2. Organization

A group of users that can own gardens. An organization is either `standard` (a community garden, club, family, etc.) or `educational` (a school or district, which may contain classrooms).

Organizations do not nest. A classroom is a separate entity inside one educational organization (see [Classroom](#18-classroom)).

```text
ORGANIZATION
--------------------------------
id
organization_type            standard | educational

name
description                  optional
is_public
member_limit                 optional, null = no limit
color                        optional, one of the class card colours; null = worked out from the id
banner_stored_file_id        -> STORED_FILE, optional, null on its deletion
logo_stored_file_id          -> STORED_FILE, optional, null on its deletion

owner_user_id                -> PROFILE
created_by_user_id           -> PROFILE
created_at
updated_at
```

`created_by_user_id` only records who created the organization; members are stored in `ORGANIZATION_MEMBERSHIP`. On creation, the creator becomes the owner (`owner_user_id`) and gets an `active` membership with the top role, Manager.

For existing organizations, migration `0017` keeps an active creator as owner. If the creator is no longer active, it selects the earliest active Manager or Educator by membership creation time, breaking ties by membership id. If there's no active Manager or Educator either, the creator stays owner, so every organization has one.

The **owner** holds every capability, can't be removed or have their role changed, and can't leave until they transfer ownership to another active member, who then gets the top role.

#### Constraints

- `member_limit`, when set, is at least 1. `invited` and `active` memberships together may not exceed it. This counts rows in another table, so it needs a trigger or app-side check.
- An organization can have any number of managers. The owner is the one person who can always manage it.

> **Overruled (2026-11-10):** the rule that at least one `active` membership keeps a role with `manage_members` is replaced by the owner.

---

### 3. Organization Membership

A user belonging to an organization, with exactly one role.

```text
ORGANIZATION_MEMBERSHIP
--------------------------------
id
organization_id              -> ORGANIZATION
user_id                      -> PROFILE
resource_role_id             -> RESOURCE_ROLE

status                       invited | active | removed
joined_at                    optional, set when status becomes active

created_at
updated_at
```

#### Constraints

- `(organization_id, user_id)` is unique: one membership per user per organization.
- The role must be a membership role (`is_membership_role`), and built-in or belonging to the same organization. This spans tables, so it needs a trigger or app-side check.
- `resource_role_id` uses `ON DELETE RESTRICT`, so a role cannot be deleted while members hold it.

#### Relationships

```text
ORGANIZATION --- has === ORGANIZATION_MEMBERSHIP
               1     N

PROFILE --- has === ORGANIZATION_MEMBERSHIP
          1     N

RESOURCE_ROLE --- given_to === ORGANIZATION_MEMBERSHIP
                1          N
```

Organizations, users, and roles may exist without memberships (partial). Every membership has exactly one of each (total).

---

### 4. Organization Invite

A link or join code that lets users join an organization, or a classroom within it. The same random `token` is used either as a link or as a code the user types in.

```text
ORGANIZATION_INVITE
--------------------------------
id
organization_id              -> ORGANIZATION
classroom_id                 optional -> CLASSROOM (null = organization invite)
resource_role_id             optional -> RESOURCE_ROLE

token                        unique
expires_at                   optional, null = never expires
max_uses                     optional, null = unlimited
use_count
revoked_at                   optional

created_by_user_id           -> PROFILE
created_at
```

#### Behaviour

- **Organization invite** (`classroom_id` null): accepting creates an `active` `ORGANIZATION_MEMBERSHIP` with `resource_role_id`.
- **Classroom invite** (`classroom_id` set): adds a student to the class. Only people who already have an `active` membership of the organization, with any role, can use it; it never joins anyone to the organization. Accepting creates a `CLASSROOM_MEMBERSHIP` with role `student`. It can't be used while the class is archived, which has its own error, and works again once the class is brought back.
- An invite is usable only while `revoked_at` is null, `expires_at` is null or in the future, and `use_count < max_uses` (when set). Anything else is rejected with an "expired or invalid invite" error. An organization invite also can't be used while the member limit is reached, which has its own error, because the code itself is fine.
- Accepting never creates a duplicate membership; the unique constraints on both membership tables enforce this. Someone already active stays as they are and doesn't use up the invite; for a classroom invite, that's anyone already in the class, as a student or an educator. Someone who left or was removed from the organization gets their old membership back, with the invite's role.

#### Constraints

- `token` is random and unguessable, not derived from names or ids.
- `resource_role_id` is required when `classroom_id` is null, and null when it is set. When set, it follows the same rules as a membership's role.
- `classroom_id`, when set, must belong to `organization_id`.
- Exactly one of `classroom_id` and `resource_role_id` is set (a check constraint, added with `classroom_id` by migration `0029`). Deleting the classroom deletes its invites.
- `token` is a 10-character code from an alphabet without `0`, `O`, `1`, and `I`, so it can be typed by hand. It is short enough to guess, so redeeming an invite must be rate limited.
- The creator of an organization invite must be an active member whose role has `manage_members`. The creator of a classroom invite must be an educator of that classroom whose role still has `teach_classes`, or a member whose role has `manage_classrooms`: the same people who may add its students. An archived classroom gets no new invites.
- `token` is unique across both kinds, so one invite link format and one code box work for either.

#### Relationships

```text
ORGANIZATION --- issues === ORGANIZATION_INVITE
               1        N

CLASSROOM --- targeted_by --- ORGANIZATION_INVITE
            1             N

RESOURCE_ROLE --- granted_by --- ORGANIZATION_INVITE
                1            N
```

---

### 4a. Rate Limit Counter

How many tries one account has used on one action in the current window. It backs the limit on wrong invite codes (see [api.md](api.md#joining-with-an-invite)). It lives in the database so the limit holds however many copies of the API are running.

```text
RATE_LIMIT_COUNTER
--------------------------------
user_id                      -> PROFILE
action                       such as "invite-code"
attempts
window_started_at

primary key (user_id, action)
```

A new window reuses the row, so the table holds at most one row per account and action and needs no cleanup.

---

## Part 2: Roles and Permissions

The model answers three separate questions:

```text
WHO?                 ORGANIZATION_MEMBERSHIP
WHERE?               GARDEN (bed and planting overrides aren't built)
WHAT CAN THEY DO?    RESOURCE_ROLE -> CAPABILITY
```

A role is a named preset of capabilities, so users pick roles rather than toggling individual actions. A membership's role is the default across the organization's gardens, and permission rows exist only for exceptions, so most members need none. Garden records themselves hold no access lists, so permissions change without touching agricultural data.

### 5. Resource Role

```text
RESOURCE_ROLE
--------------------------------
id
organization_id              optional -> ORGANIZATION (null = built-in)

name
description                  optional
is_membership_role           true = can be a membership's role
rank                         higher ranks manage lower ones

created_by_user_id           optional -> PROFILE (null = built-in)
created_at
updated_at
```

Roles are **built-in** (seeded by the app, `organization_id` null) or **custom** (created by one organization). The first iteration uses only built-in roles; custom roles are planned for later.

#### Built-in Roles

```text
Rank  Role          Capabilities                                              Used in
3     Manager       all garden capabilities, create_garden, manage_members,   every organization
                    manage_organization, manage_roles, manage_permissions,
                    manage_classrooms, teach_classes, post_discussion,
                    moderate_discussion
2     Contributor   view, create_bed, edit_bed, create_planting,              every organization
                    edit_planting, add_observation, add_milestone,
                    add_harvest, upload_photo, teach_classes,
                    post_discussion
1     Viewer        view                                                       every organization
```

These are seed data, not schema, so they can change without a migration. Roles are fixed: organizations don't edit them. Viewer and Contributor are also the levels that can be given on a single garden, along with no access.

- Every kind of organization uses the same three roles. Being educational only turns classes on. In a class, a person is an educator or a student (see [Classroom Membership](#19-classroom-membership)); that's their place in the class, not a role.
- `manage_classrooms` creates and deletes classes, chooses their educators, and gives them gardens. `teach_classes` lets someone be a class's educator, and see every class.
- `create_activity`, `manage_classroom_files`, `review_submissions`, and `submit_activity` aren't held by any role. The classroom stories that use them decide who gets them. The owner holds them, like every capability.
- `post_discussion` writes posts and replies on the organization's discussion board, and edits your own; `moderate_discussion` deletes anyone's. Every active member reads the board.
- Activities (Feature 8 Story 4) don't use `create_activity`: like the class itself, they're run by the class's educators (while their role has `teach_classes`) and by Managers (`manage_classrooms`).
- You can only change, remove, or set garden access for people and roles below your rank, and only give roles up to it. The owner is above every rank.

> **Overruled (2026-11-10):** the Member role is gone (its members became Contributors in standard organizations and Viewers in educational ones), and Viewer and Contributor became roles a member can hold. Custom roles, which an organization would define itself, are no longer planned. The `organization_id` column stays in case that changes.

> **Overruled (2026-11-12):** educational organizations used Educator (rank 3), Student (rank 2), and Viewer. Migration `0025` moved Educators to Manager and Students to Viewer, in memberships, invites, and garden role overrides (where a garden had both a Student and a Viewer override, the Viewer one stayed), and removed both roles.

#### Relationships

```text
ORGANIZATION --- defines --- RESOURCE_ROLE
               1         N
```

Both sides are partial: an organization may define no custom roles, and built-in roles have no organization.

---

### 6. Capability

One action the application understands and enforces. Capabilities are defined by the application, not by organizations.

```text
CAPABILITY
--------------------------------
id
key                          unique
description
```

```text
Garden                  Organization            Classroom
------                  ------------            ---------
view                    manage_members          create_activity
edit_garden             manage_roles            manage_classroom_files
create_bed              manage_permissions      review_submissions
edit_bed                manage_classrooms       submit_activity
create_planting         create_garden           teach_classes
edit_planting           manage_organization
add_observation         post_discussion
add_milestone           moderate_discussion
add_harvest
upload_photo
```

Adding a capability means inserting a row and assigning it to roles. Application logic must still implement and enforce it.

---

### 7. Role Capability

Associative entity resolving the M:N between roles and capabilities.

```text
ROLE_CAPABILITY
--------------------------------
resource_role_id             -> RESOURCE_ROLE
capability_id                -> CAPABILITY

primary key (resource_role_id, capability_id)
```

```text
RESOURCE_ROLE --- has === ROLE_CAPABILITY
                1     N

CAPABILITY --- granted_via === ROLE_CAPABILITY
             1             N
```

A role may temporarily have no capabilities, and a capability may be unassigned, so both are partial.

---

### 8. Garden, Bed, and Planting Permissions

Three associative entities that override a member's role for one garden, bed, or planting. They share the same shape:

```text
GARDEN_PERMISSION                  BED_PERMISSION                     PLANTING_PERMISSION
------------------------------     ------------------------------     ------------------------------
organization_membership_id         organization_membership_id         organization_membership_id
garden_id      -> GARDEN           garden_bed_id  -> GARDEN_BED       planting_id    -> PLANTING
resource_role_id                   resource_role_id                   resource_role_id
created_at                         created_at                         created_at

PK (membership, garden_id)         PK (membership, garden_bed_id)     PK (membership, planting_id)
```

`organization_membership_id` references `ORGANIZATION_MEMBERSHIP`, and `resource_role_id` references `RESOURCE_ROLE`. Any built-in or same-organization role can be assigned, including the Viewer and Contributor presets. On `GARDEN_PERMISSION`, `resource_role_id` can be null, meaning no access to that garden (migration `0027`). Giving the same membership a different role on the same resource replaces the row.

#### Relationships

Each table resolves an M:N between `ORGANIZATION_MEMBERSHIP` and its resource, and also references a role:

```text
ORGANIZATION_MEMBERSHIP --- has === GARDEN_PERMISSION / BED_PERMISSION / PLANTING_PERMISSION
                          1     N

GARDEN / GARDEN_BED / PLANTING --- referenced_by === (matching permission table)
                                 1               N

RESOURCE_ROLE --- assigned_to === GARDEN_PERMISSION / BED_PERMISSION / PLANTING_PERMISSION
                1             N
```

#### Constraints

- The membership's organization must own the garden that the resource belongs to. Personal gardens therefore never have permission rows; only their owner can access them.
- The role must be built-in or belong to that same organization.
- Only `active` memberships are considered during authorization.

#### Inheritance

A role on a broader resource applies to everything under it (garden → bed → planting), unless a more specific row exists:

```text
Alice -> Garden A -> Contributor
Alice -> Bed B    -> Viewer

Garden A                    Contributor
├── Bed A                   Contributor (inherited)
│   └── Tomatoes            Contributor (inherited)
└── Bed B                   Viewer
    └── Carrots             Viewer (inherited)
```

#### Garden Role Override

Gives everyone holding a role different access on one garden. The app calls it the role's **default access** on that garden: it covers everyone with the role, including people who join later, unless they have their own `GARDEN_PERMISSION`.

```text
GARDEN_ROLE_OVERRIDE
------------------------------
garden_id          -> GARDEN
resource_role_id   -> RESOURCE_ROLE (the role it applies to)
access_role_id     optional -> RESOURCE_ROLE (Viewer or Contributor; null = no access)
created_at

PK (garden_id, resource_role_id)
```

Only `GARDEN_PERMISSION` and `GARDEN_ROLE_OVERRIDE` are built. `BED_PERMISSION` and `PLANTING_PERMISSION` stay in this document in case they're wanted later.

#### Authorization Rule

To decide which role a user has on a planting, bed, or garden:

```text
0. Personal garden owned by the user, or a garden of an
   organization the user owns             -> full control.
1. PLANTING_PERMISSION for the planting.  (not built)
2. BED_PERMISSION for the bed.            (not built)
3. GARDEN_PERMISSION for the garden     -> that role, or no access.
3a. GARDEN_ROLE_OVERRIDE for the garden and the user's role
                                          -> that access role, or no access.
4. The garden belongs to an organization
   the user actively belongs to           -> that membership's role.
5. Otherwise deny.
```

In every case, a garden marked `is_public` can also be viewed (only `view`) by anyone signed in. Public gardens are never listed for people without other access.

The first step that matches wins, and the user then has that role's capabilities.

- Classes play no part: being in a class, or a class using a garden, never changes anyone's access. A student who should record in a class's garden needs a role, or an override, that allows it.

> **Overruled (2026-11-12):** a step between 3a and 4 used to give a class's students access to the beds and plantings shared with it (`CLASSROOM_RESOURCE`, with a per-class `student_role`). Classes now only group people and gardens.

---

## Part 3: Garden

### 9. Garden

A logical garden containing physical growing spaces, owned by exactly one user (personal garden) or one organization. Classrooms do not own gardens.

```text
GARDEN
--------------------------------
id
owner_user_id                optional -> PROFILE
organization_id              optional -> ORGANIZATION

name
description                  optional
is_public                    false by default
color                        optional, one of the class card colours; null = worked out from the id

created_by_user_id           -> PROFILE
created_at
updated_at
```

**Constraint:** exactly one of `owner_user_id` and `organization_id` is set.

Creating an organization garden takes the `create_garden` capability, because there is no garden yet to hold a garden capability. The owner of a personal garden has every garden capability on it.

Changing or deleting the garden itself takes `edit_garden`, following the [authorization rule](#authorization-rule) like everything else, so a garden override can give it or take it away.

> **Overruled (2026-11-10):** editing and deleting a garden used to go by role name (Manager or Educator) and ignore overrides; creating one used to take `manage_members`.

A public garden (`is_public`) can be viewed by anyone signed in who has its link or a bed's QR code. It is never listed for them. Gardens start private.

Deleting a user or an organization that still owns gardens is blocked (`ON DELETE NO ACTION`). Its gardens must be deleted or transferred first, which an account or organization deletion flow will need to handle.

```text
PROFILE --- owns --- GARDEN
          1      N

ORGANIZATION --- owns --- GARDEN
               1      N
```

Both are partial on the garden side because of the exclusive arc.

---

### 10. Garden Bed

A physical growing area within a garden, such as `Bed A`, `Raised Bed 2`, or `Greenhouse Bed`.

```text
GARDEN_BED
--------------------------------
id
garden_id                    -> GARDEN

name
description                  optional

qr_identifier                unique

grid_rows                    1 to 13, default 5
grid_columns                 1 to 13, default 5

created_by_user_id           -> PROFILE
created_at
updated_at
```

A bed's plantings sit on a grid of `grid_rows` by `grid_columns`, each between 1 and 13. The grid can grow at any time, but it can't shrink past an unfinished planting (see [Planting](#11-planting)). The API requires a size when a bed is made.

> **Overruled (2026-11-10):** the grid used to be beds placed in cells of the garden's grid. It moved to plantings in cells of each bed's grid, because a bed is the space people plan crops in.

Editing and deleting a bed both take `edit_bed`, because there is no separate delete capability. Deleting a bed removes everything under it.

`qr_identifier` is a random uuid generated by the database when the bed is created. It is stable and independent of mutable data such as the name, so QR codes keep working after edits.

```text
GARDEN --- contains === GARDEN_BED
         1          N
```

---

### 11. Planting

A particular crop or batch planted in a particular bed: the central agricultural record. Observations, milestones, harvests, photos, and classroom submissions all point at a planting.

```text
Bed A
├── Roma tomatoes planted March 15
└── Basil planted March 20
```

These are two plantings. A later tomato crop in the same bed is a new planting with its own history.

```text
PLANTING
--------------------------------
id
garden_bed_id                -> GARDEN_BED

crop_name
variety                      optional
crop_category                leafy_green | fruiting | root
planting_method              seed | transplant

planted_at

initial_quantity
initial_quantity_unit

grid_row                     from 1
grid_column                  from 1

expected_harvest_at          optional
expected_yield_quantity      optional
expected_yield_unit          optional

status                       planned | active | completed
ended_at                     optional

notes                        optional

created_by_user_id           -> PROFILE
created_at
updated_at
```

`grid_row` and `grid_column` are the planting's cell in its bed's grid, counted from 1. Only unfinished plantings hold a cell: two that aren't `completed` can't share one in a bed (a partial unique index), while a completed planting keeps its cell as history and frees it for the next crop. A cell must also fall inside the bed's grid; the database can't compare across tables, so the API checks it when a planting is added, moved, or reopened, and when the bed is resized. Plantings made before the cell existed were placed by migration `0020`, in the order they were made.

`status` tracks the lifecycle independently of harvests, and setting it to `completed` reaches the `crop_completed` stage. It starts as `active` unless another status is given. The API never sets `planned`: a planting records what was planted, so its date can't be in the future (see docs/api.md, Plantings). The enum value stays because removing one from a Postgres enum is a migration of its own. A planting stays `active` through any number of harvests; the user sets it to `completed`, with `ended_at`, when it is finished.

The database enforces these rules:

- `ended_at` is set when `status` is `completed`, and empty otherwise.
- `initial_quantity` is greater than 0.
- `expected_yield_quantity` and `expected_yield_unit` are set together or both empty, and the quantity is greater than 0.

A planting has one `variety`. Two varieties in the same bed are two plantings, which also keeps their harvests separate.

`crop_category` and `planting_method` are chosen by the user when the planting is added, and decide which growth stages apply to it (see [Milestone](#14-milestone)). The category is picked, never guessed from `crop_name`, which is free text:

- `leafy_green`: collards, kale, lettuce, spinach. Often harvested repeatedly without removing the plant.
- `fruiting`: tomatoes, cucumbers, peppers, squash. Flower, fruit, and are harvested repeatedly.
- `root`: carrots, radishes, beets, turnips. Harvested once, which ends the plant.

`planting_method` is `seed` for a sown seed and `transplant` for an established seedling. The API requires both. Plantings made before they existed were given `fruiting` and `seed` by migration `0023`, which offer every stage, so nothing is hidden; they can be edited. Those values stay as the columns' defaults.

```text
GARDEN_BED --- contains === PLANTING
             1          N
```

---

### 12. Growth Observation

One time-stamped observation of a planting, containing notes, measurements, photos, or any combination.

```text
GROWTH_OBSERVATION
--------------------------------
id
planting_id                  -> PLANTING

observed_at
notes                        optional

recorded_by_user_id          -> PROFILE

created_at
updated_at
```

`observed_at` is when the planting was looked at, which may be earlier than `created_at`. `recorded_by_user_id` is who recorded it. Deleting the planting deletes its observations.

```text
PLANTING --- has === GROWTH_OBSERVATION
           1     N
```

---

### 13. Observation Measurement

One numeric value recorded during an observation. Measurements are separate rows so any metric can be recorded without schema changes, and each metric can be charted over time.

```text
OBSERVATION_MEASUREMENT
--------------------------------
id
growth_observation_id        -> GROWTH_OBSERVATION

metric_name
value
unit

created_at
```

```text
Observation #41 — April 14, 2026 — "Healthy growth"
height      = 18  cm
leaf_count  = 11  count
stem_width  = 4.2 mm
```

```text
GROWTH_OBSERVATION --- has === OBSERVATION_MEASUREMENT
                     1     N
```

An observation may be note-only or photo-only, so it is partial.

The database enforces these rules:

- `value` is 0 or more. A count or size can be 0 but not negative.
- `metric_name` and `unit` are not empty or only whitespace.
- Deleting the observation deletes its measurements.

#### Units

`metric_name` and `unit` are plain text, not enums, so custom metrics and units are allowed. A standard list of common metrics and units lives in the UI as suggestions. The same applies to `PLANTING.initial_quantity_unit` and `ACTIVITY_REQUIREMENT.expected_unit`.

Values are stored exactly as recorded and never rewritten. When charts and yield comparisons combine values, standard units of the same kind are converted to a common unit at read time (e.g. mm and cm, g and kg, oz and lb). Custom units are only combined with the identical unit; values in incompatible units are rejected with an error rather than mixed.

---

### 14. Milestone

A growth stage a planting has reached, so students can recognize and celebrate its progress from planting through harvest. The stages are fixed, and each is reached at most once per planting.

> **Overruled (2026-11-14):** milestones were user-defined targets (`Reach 30 cm`), reached automatically when an observation met them or missed when a target date passed. At the client's request they are now a fixed list of growth stages that people mark themselves, by observing the plant. Custom and measurable milestones are gone.

```text
MILESTONE
--------------------------------
id
planting_id                  -> PLANTING

stage                        planted | sprouted | true_leaves | growing | flowering |
                             fruiting | first_harvest | continued_harvest | crop_completed
reached_at

recorded_by_user_id          -> PROFILE
created_at
```

#### Stages

In order, with the crop categories each applies to:

```text
Stage               leafy_green  fruiting  root   Reached
planted             yes          yes       yes    automatically, when the planting is added
sprouted            yes          yes       yes    by hand; seeds only, not transplants
true_leaves         yes          yes       yes    by hand
growing             yes          yes       yes    by hand
flowering                        yes              by hand
fruiting                         yes              by hand
first_harvest       yes          yes       yes    automatically, with the first harvest
continued_harvest   yes          yes              automatically, with the second harvest
crop_completed      yes          yes       yes    automatically, when the planting is completed
```

- **By hand:** anyone with `add_milestone` marks the stage when they see it. Nothing is worked out from dates or measurements: noticing the stage is part of the lesson.
- **No gaps:** a plant can't reach a stage without the ones before it, so marking a stage also marks the stages leading up to it that the planting hasn't reached, on the same date and by the same person. Stages that don't apply are left out, so a transplant marked `true_leaves` goes from `planted` straight to `true_leaves`.
- **Unmarking** a stage marked by mistake deletes it and every later stage marked by hand, which keeps there being no gaps. Stages reached automatically stay. While the planting has reached `first_harvest`, its stages marked by hand can't be unmarked: a harvested plant went through them. Deleting its harvests allows it again.
- **Order:** a stage's `reached_at` is no earlier than the stage before it that the planting reached, and no later than the one after it.
- **Automatic stages follow their records** and can't be marked or unmarked by hand. `planted` is dated `planted_at` and moves with it. `crop_completed` is dated `ended_at`, and reopening the planting removes it. Completing a planting is never refused because of stage order.
- **Harvest stages** follow the harvests: `first_harvest` is dated by the earliest harvest and `continued_harvest` by the second, each recorded by whoever recorded that harvest. Recording one earlier, re-dating one, or deleting one moves them, or removes them when there are fewer harvests. They never refuse a harvest because of stage order. A stage that moves keeps its milestone, so whoever has seen it isn't congratulated again. While there are harvests, the stages marked by hand leading up to `first_harvest` that the planting hasn't reached are marked, as for marking by hand: dated by the first harvest and recorded by whoever recorded it. That happens when `first_harvest` is reached, and when a new crop type brings in stages, such as a harvested leafy green becoming a fruiting crop, since those couldn't be marked by hand between stages already reached. A harvest dated before the last stage reached ahead of them isn't refused, so they're dated by that stage instead, to stay in order. They stay when the harvest is re-dated or deleted.
- `recorded_by_user_id` is who marked the stage, or whose action reached it automatically (who added the planting, recorded the harvest, or completed it).
- Changing a planting's `crop_category` or `planting_method` is refused while it has a stage marked by hand that the new values don't allow (for example `flowering` on a change to `root`). Those stages are unmarked first. Harvest stages follow the new category instead: a change to `root` removes `continued_harvest`, and a change from `root` reaches it if the planting has a second harvest.
- A planting's `planted_at` can't move to a day after its first harvest, as a harvest can't be recorded before the planting day.

The congratulatory message for each stage lives in the app, not the database.

The database enforces these rules:

- A planting has each `stage` at most once (unique on `planting_id`, `stage`).
- Deleting the planting deletes its milestones.

Stage applicability and order involve the planting and its other milestones, so the API checks them.

```text
PLANTING --- reaches === MILESTONE
           1         N
```

Every planting added through the API has at least `planted`. Migration `0024` gave existing plantings `planted`, dated `planted_at`, and completed ones `crop_completed`, dated `ended_at`, both credited to whoever added the planting.

#### Milestone View

Records that a person has seen a milestone's congratulatory message, so it pops up once for each person who can view the planting.

```text
MILESTONE_VIEW
--------------------------------
milestone_id                 -> MILESTONE
user_id                      -> PROFILE
seen_at

primary key (milestone_id, user_id)
```

- When someone opens a planting with milestones they haven't seen, the app shows the message for the latest one and records all of them as seen. Someone who first opens a planting late in the season gets one message, not a stack of them.
- The person who marks a stage sees its message right away, and it is recorded as seen for them.
- Unmarking a stage deletes its views. Marking it again is a new milestone, so it pops up again.
- Milestones the migration added have no views, so they pop up like any other. Plantings that existed then were test data.

```text
MILESTONE --- seen by --- MILESTONE_VIEW
            1         N
```

---

### 15. Harvest

One harvesting event for a planting. A harvest does not end the planting, and a planting can have any number of harvests:

```text
June 10 -> 3 lb
June 18 -> 4 lb
June 27 -> 2.5 lb      (all one tomato planting)
```

```text
HARVEST
--------------------------------
id
planting_id                  -> PLANTING

harvested_at

yield_quantity
yield_unit

destination                  optional
notes                        optional

recorded_by_user_id          -> PROFILE

created_at
updated_at
```

A harvest records only the amount collected. One-time crops (carrots) work the same way as repeat crops: record each harvest, then mark the planting `completed`. A `completed` planting can still be harvested, so the last pick can be recorded after it is marked finished.

- `harvested_at` is a calendar day, stored at noon UTC like `PLANTING.planted_at`. It can't be after today or before the planting's day; the API checks this.
- `destination` is free text, such as "Cafeteria" or "Donated". The app offers common destinations as suggestions.
- `yield_quantity` and `yield_unit` follow [Units](#units): the value is stored exactly, and any unit is allowed.

The database enforces these rules:

- `yield_quantity` is greater than 0.
- `yield_unit` is not empty or only whitespace.
- Deleting the planting deletes its harvests.

A planting's first harvest reaches its `first_harvest` stage, and its second reaches `continued_harvest` where that stage applies (see [Milestone](#14-milestone)). The milestone and the harvest are saved together.

```text
PLANTING --- produces === HARVEST
           1          N
```

---

### 16. Stored File

Metadata for any file in Supabase Storage. Photos, submission evidence, and classroom files all point here, so upload, storage, and cleanup logic is written once. File contents are never stored in the database.

```text
STORED_FILE
--------------------------------
id

storage_bucket
storage_object_key
original_filename
media_type
byte_size
sha256_checksum              optional

uploaded_by_user_id          -> PROFILE
created_at
```

---

### 17. Photo

A photo attached to a planting, observation, or harvest.

```text
PHOTO
--------------------------------
id
stored_file_id               -> STORED_FILE, unique

planting_id                  optional -> PLANTING
growth_observation_id        optional -> GROWTH_OBSERVATION
harvest_id                   optional -> HARVEST

caption                      optional

created_at
```

**Constraint:** exactly one of `planting_id`, `growth_observation_id`, and `harvest_id` is set. The uploader is `STORED_FILE.uploaded_by_user_id`.

The database enforces that exactly one of the three is set. Deleting the observation or harvest deletes its photos.

A stored file with no photo pointing at it is a pending upload. A photo's file is stored at `plantings/<planting_id>/<random id>.<extension>`, so a pending file can still be traced to its planting. An observation's or harvest's photo is stored under its planting the same way, so deleting a planting, bed or garden finds every file to remove.

```text
STORED_FILE --- backs === PHOTO
              1       1

PLANTING --- has --- PHOTO
           1     N

GROWTH_OBSERVATION --- has --- PHOTO
                     1     N

HARVEST --- has --- PHOTO
          1     N
```

Parents need no photos (partial). Each photo belongs to exactly one parent, so it is partial in each individual relationship.

---

## Part 4: Classroom

Classroom features sit on top of garden records. Students record real observations and harvests on real plantings, and submissions point at those records rather than copying them, so classwork becomes part of the garden's history.

### 18. Classroom

A single class, such as `Biology Period 2`, within one educational organization. A class groups people (its educators and students) and the gardens it uses. It never gives anyone access to a garden: that still comes only from organization roles and garden overrides.

```text
CLASSROOM
--------------------------------
id
organization_id              -> ORGANIZATION

name
section_label                optional, such as "Period 2"
description                  optional
color                        one of a fixed set of card colours, default green
status                       active | archived
archived_at                  optional, set exactly when status is archived

created_by_user_id           -> PROFILE
created_at
updated_at
```

- Ending a class archives it. An archived class keeps its members, gardens, activities, and submissions; students no longer see it, and its activities can't change until it's brought back. Deleting a class removes it and everything that belongs only to it (its memberships, its garden list, its activities and submissions). Garden records are never deleted with a class.
- `color` is checked by the API against its list of colours, so a new colour needs no migration.

#### Constraints

- The organization must be `educational`. This spans tables, so the API checks it.
- The creator must be an active member whose role has `manage_classrooms`. The creator becomes the classroom's first educator.
- `status = archived` exactly when `archived_at` is set (a check constraint).
- Classrooms are independent: one classroom's members, activities, and files are not visible through another.

```text
ORGANIZATION --- has --- CLASSROOM
               1     N
```

---

### 19. Classroom Membership

Places an organization member in a classroom as an educator or a student. It points at the user's `ORGANIZATION_MEMBERSHIP`, so only organization members can be in a class.

```text
CLASSROOM_MEMBERSHIP
--------------------------------
id
classroom_id                 -> CLASSROOM
organization_membership_id   -> ORGANIZATION_MEMBERSHIP

role                         educator | student

created_at
```

- Removing someone from a class deletes the row. Removing someone from the organization, or their leaving, deletes all their classroom memberships, the same way their garden overrides are deleted.
- Educator and student are places in a class, not organization roles. What an educator may do is decided by the API, from this row and the member's organization role.

#### Constraints

- `(classroom_id, organization_membership_id)` is unique: no duplicate class membership, and nobody is both an educator and a student of one class.
- The organization membership must belong to the classroom's organization, and must be `active` for the classroom membership to count.
- An `educator` needs an organization role with `teach_classes` (Manager or Contributor). This is checked when they're added, and again on every request, so someone moved to Viewer stops acting as an educator at once. A `student` can hold any role.

```text
CLASSROOM --- has === CLASSROOM_MEMBERSHIP
            1     N

ORGANIZATION_MEMBERSHIP --- has === CLASSROOM_MEMBERSHIP
                          1     N
```

---

### 20. Classroom Garden

A garden of the organization that a classroom uses. It's a grouping: it shows the class where its work happens, and changes nobody's access.

```text
CLASSROOM_GARDEN
--------------------------------
classroom_id                 -> CLASSROOM
garden_id                    -> GARDEN

added_by_user_id             -> PROFILE
created_at

primary key (classroom_id, garden_id)
```

#### Constraints

- The garden must belong to the classroom's organization. Personal gardens can't be used by a class.
- `added_by_user_id` must be an active member whose role has `manage_classrooms`.
- Classes use whole gardens, never single beds or plantings, because access is decided per garden.

```text
CLASSROOM --- uses === CLASSROOM_GARDEN
            1      N

GARDEN --- used_by --- CLASSROOM_GARDEN
         1         N
```

> **Overruled (2026-11-12):** this replaces `CLASSROOM_RESOURCE`, which shared single beds or plantings with a class and gave its students access to them, with a `student_role` on the classroom and an optional role per resource.

---

### 21. Classroom Activity

Work an educator sets a class. It goes to every student of the class, including students who join later. It can be about one of the class's gardens, or one bed or planting in one.

```text
CLASSROOM_ACTIVITY
--------------------------------
id
classroom_id                 -> CLASSROOM
garden_id                    optional -> GARDEN
garden_bed_id                optional -> GARDEN_BED
planting_id                  optional -> PLANTING

title
instructions
due_at

status                       draft | published | closed | archived
published_at                 optional, set when first published

created_by_user_id           -> PROFILE
created_at
updated_at
```

- **Statuses:** `draft` → `published` → `closed`, which can be reopened (`published`). A `published` or `closed` activity can be `archived`, which hides it from students, and brought back as `closed`. Only drafts can be deleted. Students see `published` and `closed` activities.
- Publishing needs at least one requirement and a `due_at` still to come. Once a student has started a submission, the requirements and the linked garden, bed, or planting are fixed.
- Deleting the class deletes its activities, their requirements, and their submissions.

#### Constraints

- At most one of `garden_id`, `garden_bed_id`, and `planting_id` is set (a check constraint). The API checks it's one of the class's gardens, or in one, and that the educator can view it. Deleting it sets the column to null and keeps the activity (`ON DELETE SET NULL`). Taking the garden off the class keeps the link.
- `published_at` is set exactly when `status` isn't `draft` (a check constraint).
- `title` and `instructions` aren't empty or only whitespace.
- Indexed on `(classroom_id, due_at)`, the order a class's activities are listed in.

```text
CLASSROOM --- has === CLASSROOM_ACTIVITY
            1     N

GARDEN / GARDEN_BED / PLANTING --- referenced_by --- CLASSROOM_ACTIVITY
                                 1               N
```

> **Overruled (2026-11-28):** activities had `is_assigned_to_whole_class` and `allows_resubmission`, with an `ACTIVITY_ASSIGNMENT` per student and educator-granted resubmissions. Per D6HT-90 to D6HT-93, every activity goes to the whole class, and choosing students and resubmission settings are gone, so `ACTIVITY_ASSIGNMENT` isn't built and submissions point at the activity and student directly. A whole garden can now be linked too (`garden_id`), since classes use whole gardens.

---

### 22. Activity Requirement

Evidence a student must submit for an activity.

```text
ACTIVITY_REQUIREMENT
--------------------------------
id
classroom_activity_id        -> CLASSROOM_ACTIVITY

requirement_type             measurement | observation | photo
metric_name                  set exactly for a measurement
expected_unit                optional, only for a measurement
minimum_count                1 or more, default 1
instructions                 optional
position                     the order the educator wrote them in

created_at
updated_at
```

`minimum_count` means:

```text
observation    at least N observations included in the submission
measurement    at least N measurements of metric_name (in expected_unit) across included observations
photo          at least N photos across included observations and evidence
```

- The database enforces that `metric_name` is set exactly for a measurement, `expected_unit` only on one, neither is blank, `minimum_count` is at least 1, and `(classroom_activity_id, position)` is unique.
- The API allows up to 10, at most one observation and one photo requirement, one measurement per metric (ignoring case), and a `minimum_count` up to 50. Changing them replaces the whole list.

```text
CLASSROOM_ACTIVITY --- has === ACTIVITY_REQUIREMENT
                     1     N
```

---

### 23. Activity Assignment

> **Overruled (2026-11-28):** not built. Every activity goes to the whole class (see [Classroom Activity](#21-classroom-activity)), so who it's for is the class's current students, and submissions point at the activity and the student.

---

### 24. Activity Submission

One version of a student's work on an activity. A student starts a version as a draft, then hands it in (`submitted`) or discards it; a handed-in version can be withdrawn. The newest version, once withdrawn, can be turned back into a draft (clearing `submitted_at`) and handed in again as the same version. Otherwise, handing in again starts a new version from the last one; earlier versions are kept as history. See [api.md](api.md#activity-submissions).

```text
ACTIVITY_SUBMISSION
--------------------------------
id
classroom_activity_id        -> CLASSROOM_ACTIVITY
student_user_id              -> PROFILE
version                      1, 2, 3, …
planting_id                  optional -> PLANTING (null once the planting is deleted)

status                       draft | submitted | withdrawn
submitted_at                 optional, set once submitted

created_at
updated_at
```

- A student has at most one `draft` of an activity at a time. Only `published` activities take new work.
- Educators see the latest submitted version. `submitted`, `late`, `missing`, and `pending` (not submitted, not yet due) are calculated from `CLASSROOM_ACTIVITY.due_at` and that version's `submitted_at`, not stored. Late submissions are accepted. Drafts and withdrawn versions don't count.
- Only the class's current students are counted, so a student who leaves the class drops out of its participation, and their rows stay as history.

#### Constraints

- `(classroom_activity_id, student_user_id, version)` is unique, and `version` is at least 1.
- `(classroom_activity_id, student_user_id)` is unique among drafts (a partial unique index).
- `submitted_at` is set unless `status` is `draft`.
- `planting_id` is required when a version is created (checked by the API). It must be a planting the activity is about: the linked planting, one in the linked bed or garden, or, with no link, one in the class's gardens; and the student must be able to see it. The student must be a student of the activity's class.
- Indexed on `(classroom_activity_id, status, student_user_id)`, for who has submitted each activity, as well as by student and planting.
- Deleting the activity deletes its submissions.

```text
CLASSROOM_ACTIVITY --- has --- ACTIVITY_SUBMISSION
                     1     N

PROFILE --- submits --- ACTIVITY_SUBMISSION
          1         N

PLANTING --- referenced_by --- ACTIVITY_SUBMISSION
           1               N
```

A student has no submissions until they start one.

---

### 25. Submission Observation

Associative entity linking a submission version to the real observations it uses as evidence. Including an observation does not copy it, and an observation can be evidence in more than one submission.

```text
SUBMISSION_OBSERVATION
--------------------------------
activity_submission_id       -> ACTIVITY_SUBMISSION
growth_observation_id        -> GROWTH_OBSERVATION

primary key (activity_submission_id, growth_observation_id)
```

**Constraints:** the observation belongs to the submission's planting and was recorded by the submission's student (checked by the API). Deleting either row's parent deletes the link (`ON DELETE CASCADE`). Indexed on `growth_observation_id`.

```text
ACTIVITY_SUBMISSION --- includes === SUBMISSION_OBSERVATION
                      1          N

GROWTH_OBSERVATION --- included_in === SUBMISSION_OBSERVATION
                     1             N
```

---

### 26. Submission Evidence

Files attached to a submission version that are not garden records, such as a worksheet or a photo of written work. Photos of the plant itself belong on an observation as a `PHOTO`, so they stay part of the planting's history.

```text
SUBMISSION_EVIDENCE
--------------------------------
activity_submission_id       -> ACTIVITY_SUBMISSION
stored_file_id               -> STORED_FILE

evidence_kind                photo | document
caption                      optional
created_at

primary key (activity_submission_id, stored_file_id)
```

- Only `photo` (JPEG or PNG) is accepted for now; `document` is kept for PDFs later. A version has at most 10.
- Files live in the photos bucket under `classrooms/<classroom id>/submissions/<submission id>/`, so one can only be attached to the version it was uploaded for, and deleting the class finds them.
- A new version keeps the last version's evidence, so a file can be evidence on several versions. It's deleted once no version has it. Indexed on `stored_file_id`.

```text
ACTIVITY_SUBMISSION --- has === SUBMISSION_EVIDENCE
                      1     N

STORED_FILE --- attached_as === SUBMISSION_EVIDENCE
              1             N
```

---

### 27. Classroom File

Educational material that an educator publishes to a classroom. The file itself is a `STORED_FILE`; this row links it to the class and adds its title and publishing details. The uploader is `STORED_FILE.uploaded_by_user_id`.

```text
CLASSROOM_FILE
--------------------------------
id
classroom_id                 -> CLASSROOM
stored_file_id               -> STORED_FILE, unique

title
description                  optional
topic                        optional

published_at                 optional

created_at
updated_at
```

```text
CLASSROOM --- has === CLASSROOM_FILE
            1     N

STORED_FILE --- backs === CLASSROOM_FILE
              1       1
```

---

## Part 5: Discussion

Each organization has one discussion board, read by every active member. Posts are listed newest first, with replies under them one level deep, like Google Classroom's Stream.

### 28. Discussion Post

```text
DISCUSSION_POST
--------------------------------
id
organization_id              -> ORGANIZATION (deleting it deletes the post)
author_user_id               -> PROFILE

body                         1 to 2000 characters, never blank
edited_at                    optional, set when its author changes it

created_at
updated_at
```

- Writing a post takes `post_discussion`. Only its author changes it, while they still hold `post_discussion`. Its author deletes it, and so does anyone with `moderate_discussion`. Deleting it deletes its replies, photos, links, and the photos' files.
- A removed member's or deleted account's posts stay, credited to them (a deleted account reads "Deleted user").

```text
ORGANIZATION --- has --- DISCUSSION_POST
               1     N
```

### 29. Discussion Reply

Text only, 1 to 1000 characters, like a class comment in Google Classroom.

```text
DISCUSSION_REPLY
--------------------------------
id
post_id                      -> DISCUSSION_POST (deleting it deletes the reply)
author_user_id               -> PROFILE

body
edited_at                    optional

created_at
updated_at
```

Editing and deleting follow the post's rules.

```text
DISCUSSION_POST --- has --- DISCUSSION_REPLY
                  1     N
```

### 30. Discussion Post Photo

Up to 4 photos on a post, in the order its author chose; the first is shown large.

```text
DISCUSSION_POST_PHOTO
--------------------------------
post_id                      -> DISCUSSION_POST
stored_file_id               -> STORED_FILE, unique
position                     unique within the post

primary key (post_id, stored_file_id)
```

The file is stored at `discussions/<organization_id>/<random id>.<extension>`, a folder of its own, so an upload for the board can't become the organization's banner or logo, or a planting's photo. A stored file there with no row is a pending upload.

### 31. Discussion Post Link

Up to 3 links on a post, each to one planting, observation, or harvest in one of the organization's gardens that the author could see when linking it.

```text
DISCUSSION_POST_LINK
--------------------------------
id
post_id                      -> DISCUSSION_POST
planting_id                  optional -> PLANTING
growth_observation_id        optional -> GROWTH_OBSERVATION
harvest_id                   optional -> HARVEST
position                     unique within the post
```

- **Constraint:** exactly one of `planting_id`, `growth_observation_id`, and `harvest_id` is set.
- Deleting the record deletes the link (`ON DELETE CASCADE`); the post stays.
- A link gives nobody access. A reader who can't see the record's garden gets it locked, without its name.

---

## Limits

The API caps how much can be created (`backend/src/lib/limits.ts`). The caps are conservative upper bounds, set to stop runaway growth and abuse rather than normal use, and should be tuned once real usage is known. Creating past one is refused (see [Limits](api.md#limits) in api.md).

| Limit | Cap | What counts |
| --- | --- | --- |
| Organizations a person owns | 20 | Organizations whose `owner_user_id` is them |
| Organizations a person is in | 100 | Their `active` memberships, owned organizations included. `invited` and `removed` don't count |
| Gardens per organization, and a person's personal gardens | 100 each | Every garden of that organization, or with that `owner_user_id` |
| Beds per garden | 100 | Every bed in the garden |
| Plantings per bed | 2,000 | Every planting the bed has had, `completed` ones included |
| Observations per planting, and harvests per planting | 5,000 each | Every observation, or every harvest, of the planting |
| Classes per organization | 200 | Every classroom, `archived` ones included |
| Activities per class | 500 | Every activity, in any status |
| An amount | 1,000,000 | A planting's initial quantity or expected yield, or a harvest's yield |

Photos (50 per planting) and members (the organization's `member_limit`) have their own caps, described with those tables.

---

## Lifecycle and Deletion

- Deleting a garden or bed requires confirmation and removes everything under it: beds, plantings, observations, measurements, milestones, harvests, photos, and a deleted garden's place on any class (`ON DELETE CASCADE`). The photos' files are removed from Storage by the application.
- Classroom submissions survive the deletion of the garden records they used. `ACTIVITY_SUBMISSION.planting_id` and `CLASSROOM_ACTIVITY`'s garden, bed, or planting become null (`ON DELETE SET NULL`), and the deleted observations drop out of `SUBMISSION_OBSERVATION`. Submission status, timestamps, and `SUBMISSION_EVIDENCE` files are kept.
- A `completed` planting is read-only for students. Educators and managers can still edit it.
- An `archived` classroom keeps its members, gardens, activities, and submissions. Students no longer see it.
- Removing a membership (`status = removed`) keeps the user's past records; their `*_user_id` references remain.
- Removing an organization membership, or leaving, deletes every classroom membership that points at it.
- Deleting a planting, observation, or harvest deletes the discussion links to it. Deleting a discussion post deletes its replies, photos, links, and the photos' files.

---

## Future Work

- **Custom roles:** organizations will be able to create their own roles from the capability list. The schema already supports this (`RESOURCE_ROLE.organization_id`); only the UI and seed rules are missing.
- **Crop presets:** each planting currently stores its crop as plain `crop_name` and optional `variety`. A later `crop_preset_id` on `PLANTING` can replace these or keep them as overrides.
