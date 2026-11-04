# User Flows

A rough outline of the app's main flows. Subject to change as designs and requirements evolve.

Visual details are in [ui-spec.md](ui-spec.md); the records behind each screen are in [data-model.md](../data-model.md).

## 1. Authentication

```text
Landing
├── Sign up
│   ├── Invalid password      → password requirements error → correct fields
│   ├── Email already in use  → email error → correct fields or log in
│   └── Account created       → welcome dialog → Continue → Home
└── Log in
    ├── Invalid credentials   → "Invalid email or password" → retry
    ├── Success               → Home
    └── Forgot password
        └── Submit email      → "If an account exists, we've sent a reset link"
```

- Passwords need at least 8 characters, an uppercase letter, a lowercase letter, and a number. Configure the same rule in Supabase Auth so the backend enforces it too.
- Sign-in and password-reset messages never reveal whether an email is registered (see [security.md](../security.md#1-authentication)).

## 2. Navigation

Signed-in users land on **Home** and move between five tabs:

```text
Home | Gardens | Statistics | Organizations | Profile
```

| Tab           | Contents                                                                                                              |
| ------------- | --------------------------------------------------------------------------------------------------------------------- |
| Home          | Dashboard: summary metrics, garden snapshot, current organization card, and placeholder text when there's nothing yet |
| Gardens       | The user's personal gardens and the organization gardens they can access                                              |
| Statistics    | Growth charts and harvest totals                                                                                      |
| Organizations | Current memberships, public organizations, and organization creation                                                  |
| Profile       | Account settings, Classroom Mode, and sign out                                                                        |

## 3. Gardens and plantings

```text
Gardens
├── Create garden → name, description, grid size → garden detail
├── Scan a bed's QR code → camera → bed detail
└── Garden → garden detail (beds on the garden's grid)
    ├── Edit garden → name, description, grid size (the garden's owner, or a Manager or Educator)
    ├── Delete garden → confirm (the same people)
    ├── Empty cell (+) → name, description → bed detail, in that cell (the only way to add a bed)
    └── Bed → bed detail (plantings)
        ├── Add planting → planting detail
        └── Planting → planting detail
```

**Add planting** form:

| Field             | Required |
| ----------------- | -------- |
| Crop name         | Yes      |
| Planting date     | Yes      |
| Quantity and unit | Yes      |
| Variety           | No       |
| Notes             | No       |
| Photo             | No       |

- Missing required fields show inline errors and keep everything already entered.
- Success shows a confirmation banner and returns to the bed with the new planting.
- Deleting a garden or bed asks for confirmation first and removes everything inside it.
- Scanning a bed's printed QR code, in the app or with the phone's own camera, opens that bed. A code that isn't a bed label, and a bed that doesn't exist or that the person can't see, each show a message and let them scan again. Scanning never gives access the person doesn't already have.

## 4. Planting detail

```text
Planting detail
├── Record harvest     → date, quantity and unit, destination?, notes?, photo? → harvest added
├── Add observation    → date/time, measurements?, notes?, photo?            → observation added
├── Milestones         → add, mark reached, view upcoming / reached / missed
└── Growth chart       → choose a metric and time range
```

Fields marked `?` are optional. A planting can be harvested any number of times; each harvest is added to its history.

## 5. Organizations

```text
Organizations
├── My organization → organization detail (Gardens | Statistics)
├── Public organization → Join
├── Join with code or link → organization detail
└── Create organization
    ├── Incomplete form → inline errors
    └── Created → "You are the manager of this organization." → Continue → organization detail
```

- Organization statistics cover only the selected organization.
- The creation form sets the name, description, whether it's educational, and an optional member limit.
- Managers can view members, change roles and permissions, create and revoke invites, and remove members. The last manager can't leave or be demoted.
- Invalid or expired invites, and full organizations, show a clear error.

## 6. Profile and sign out

```text
Profile
├── Classroom Mode → Educator dashboard
└── Sign out → confirmation dialog
    ├── Cancel   → Profile
    └── Sign out → Landing
```

The sign-out confirmation uses a destructive (red) action next to a neutral Cancel.

## 7. Classroom Mode (educators)

Classroom Mode replaces the main tabs with:

```text
Home | Classrooms | Gardens | Profile
```

Each classroom has its own tabs:

```text
Overview | Assignments | Resources | People
```

```text
Classrooms
├── No classrooms → Create classroom → classroom created → Overview
└── Classroom → Overview
    ├── People → Add students (invite link or join code)
    ├── Resources
    │   ├── Garden resources → pick garden → pick bed or planting → shared with class
    │   └── Files → upload file
    ├── Class permissions → review what students can do
    └── Assignments
        ├── New assignment → details, due date, evidence requirements, resubmission setting → publish
        └── Assignment → progress (Submitted | Late | Missing) → student submission → evidence
```

By default, students can add observations, measurements, and photos to shared resources, but can't edit shared beds or plantings, other students' records, or educator files.

## 8. Feedback states

| Flow                | State                     | Feedback                               |
| ------------------- | ------------------------- | -------------------------------------- |
| Sign up             | Invalid password          | Password requirements error            |
| Sign up             | Email already in use      | Email error                            |
| Sign up             | Account created           | Welcome dialog                         |
| Log in              | Invalid credentials       | Generic sign-in error                  |
| Forgot password     | Email submitted           | Neutral "reset link sent" confirmation |
| Add planting        | Missing required fields   | Inline field errors                    |
| Add planting        | Planting added            | Success banner                         |
| Create organization | Incomplete form           | Inline field errors                    |
| Create organization | Created                   | Manager success dialog                 |
| Join organization   | Invalid, expired, or full | Clear error                            |
| Delete garden/bed   | Requested                 | Destructive confirmation               |
| Sign out            | Requested                 | Destructive confirmation               |

Every error pairs color with an icon and text (see [ui-spec.md](ui-spec.md)).

## Open questions

1. **Garden layout.** A garden is shown as a grid of spaces, up to 13 by 13, with a size set when the garden is created. Still open: a "garden full" state, and moving a bed to another cell from the grid (today a bed's cell is set when it is added, and the API can move it).
2. **Classroom discussions.** Discussion screens for classrooms have been sketched, but nothing in the data model supports them. In scope or not?
3. **Joining public organizations.** Does Join add the user immediately, or send a request for a manager to approve? Today the data model only supports joining by invite.
4. **Student side of Classroom Mode.** Viewing assignments and submitting work still need flows.
