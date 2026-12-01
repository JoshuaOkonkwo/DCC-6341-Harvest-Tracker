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

Signed-in users land on **Home** and move between five tabs. The exception is a link from outside the app, covered in [Links while signed out](#9-links-while-signed-out).

```text
Home | Gardens | Statistics | Organizations | Profile
```

| Tab           | Contents                                                                                                              |
| ------------- | --------------------------------------------------------------------------------------------------------------------- |
| Home          | Dashboard: this week's yield, with a bar for each day, beside the latest harvest (once there are harvests); Recent activity, the latest planting in each of the gardens you were most recently active in, one per garden, each opening the planting (or your newest garden before anything's recorded); the organization you were most recently active in with your role and gardens; and a first-garden prompt when there's nothing yet |
| Gardens       | The user's personal gardens and the organization gardens they can access                                              |
| Statistics    | Growth charts and harvest totals                                                                                      |
| Organizations | Current memberships, public organizations, and organization creation                                                  |
| Profile       | Account settings and sign out                                                                                         |

## 3. Gardens and plantings

```text
Gardens
├── Create garden → name, description, public → garden detail
├── Scan a bed's QR code → camera → bed detail
└── Garden → garden detail (list of beds)
    ├── Edit garden → name, description, public (anyone whose role on it has edit_garden)
    │   └── Delete garden, at the bottom of editing → confirm in place
    ├── Add bed → name, description, grid size → bed detail
    └── Bed → bed detail (plantings on the bed's grid, or as a list)
        ├── Edit bed → arrange plantings (anyone with edit_planting)
        │   ├── Drag a planting, or tap it then a cell → moved; onto another planting → swapped
        │   ├── × on a planting → confirm → deleted straight away
        │   ├── Save changes → every move saved at once → "Plantings moved."
        │   ├── Cancel → every move undone
        │   └── Edit details → name, description, grid size (anyone with edit_bed)
        │       └── Delete bed, at the bottom → confirm in place
        ├── Empty cell (+) → add planting in that cell (the only way to add a planting)
        └── Planting → planting detail → mark as finished (frees its cell) or reopen
```

**Add planting** form:

| Field             | Required |
| ----------------- | -------- |
| Crop name         | Yes      |
| Crop type         | Yes      |
| Started from      | Yes      |
| Planting date     | Yes      |
| Quantity and unit | Yes      |
| Variety           | No       |
| Notes             | No       |
| Photo             | No       |

- Missing required fields show inline errors and keep everything already entered.
- **Crop type** is Leafy greens, Fruiting crops, or Root crops, each with examples (kale, lettuce · tomatoes, peppers · carrots, beets). **Started from** is Seed or Transplant. Together they decide which growth stages the planting has.
- The planting date can't be after today: a planting records what was planted.
- Success shows a confirmation banner and returns to the bed with the new planting.
- Deleting a garden or bed asks for confirmation first and removes everything inside it.
- **Arranging a bed:** plantings wiggle (not under Reduce Motion) and are dragged after a short hold. Tapping a planting and then a cell does the same, and works with a screen reader. Moves wait for Save changes and are sent together, so a swap is one change. If the bed changed meanwhile, nothing is saved: the person is told and starts again from the bed as it is now. Edit details is hidden once something has moved, so leaving for the form never loses moves. Without `edit_planting`, Edit bed opens the details form directly.
- A garden or bed the person can see but not change says **View only**, and to ask a Manager.
- A garden, bed, or planting that comes back as not found (deleted, or access taken away while it was open) says so and offers Go back, not Try again.
- On a garden's access page, each role has a **default access** there (what everyone with the role gets, including people who join later), and a person can be given their own access: Contributor, Viewer, or No access. A person's own access always comes first.
- Scanning a bed's printed QR code, in the app or with the phone's own camera, opens that bed. A code that isn't a bed label, and a bed that doesn't exist or that the person can't see, each show a message and let them scan again. Scanning never gives access the person doesn't already have.

## 4. Planting detail

```text
Planting detail
├── Edit planting      → details and photos → back to the planting, "Changes saved." toast
│   └── Delete planting, at the bottom → confirm in place → back to the bed, "Planting deleted."
├── Photos (+N)        → every photo, three across → full size, delete there if allowed
├── Record harvest     → date, quantity and unit, destination?, notes?, photo? → harvest added
├── Add observation    → date/time, measurements?, notes?, photos?           → observation added
├── Growth stages      → see the stages reached and to come, mark or unmark one
└── Growth chart       → choose a metric and time range
```

Fields marked `?` are optional. A planting can be harvested any number of times; each harvest is added to its history.

**Record harvest** form, opened from Record harvest beside the planting's Harvests (anyone with `add_harvest`, including on a finished planting):

| Field           | Required                                                                                         |
| --------------- | ------------------------------------------------------------------------------------------------ |
| Date harvested  | Yes, and it starts at today                                                                      |
| Amount and unit | Yes. One field: the amount, then the unit. Units are weight (g, kg, oz, lb) or count (items, bunches, heads), or any other typed. The unit starts as the planting's latest harvest's, and is empty on its first |
| Where it went   | No. Free text, with one-tap suggestions: Cafeteria, Taken home, Donated, Sold, Composted         |
| Notes           | No                                                                                               |
| Photos          | No, up to 10, and only for those with `upload_photo`                                             |

- The date can't be in the future or before the planting's day. The amount is a number greater than 0.
- Mistakes show next to their field and keep everything entered. Photos are sent first and the harvest is saved with them in one request, so it's saved whole or not at all. Trying again doesn't send the photos again.
- Success goes back to the planting, which says "Harvest recorded." and lists its harvests, most recently harvested first, as rows in one card: the day ("Jun 10", with the year only when it isn't this year), the amount in bold, and where it went. A harvest with notes or photos has a small ▾ and opens in place to show them (the whole notes, and its photos on one line), and closes again; one without stays a single line. Screen readers hear each row as one sentence.
- Each harvest row has a quiet **Edit** at its end for anyone with `edit_planting`, and for whoever recorded it while they still have `add_harvest`. Rows carry no Delete. Edit opens the same form filled in, with Save changes; only what changed is sent, and it says "Changes saved." Its photos are listed below the form, each deletable in the full-size view (by `edit_planting`, or whoever added it). Photos can't be added to a harvest once it's recorded.
- **Delete harvest** is a red text button at the very bottom of the edit screen. It asks to confirm in place, then removes the harvest and its photos, goes back to the planting, and says "Harvest deleted."

**Add observation** form, opened from Add observation beside the planting's Observations (anyone with `add_observation`):

| Field        | Required                                             |
| ------------ | ---------------------------------------------------- |
| Date, time   | Yes, and they start at now                           |
| Measurements | No. Each has a metric, a value, and a unit, up to 20 |
| Notes        | No                                                   |
| Photos       | No, up to 10, and only for those with `upload_photo` |

- An observation needs notes, a measurement, or a photo. A blank measurement row is ignored.
- Each measurement is one line: its name, the value and unit in one field, and a remove button. Common metrics are one-tap chips ("+ Height", "+ Width", "+ Stem width", "+ Leaf count", "+ Flower count", "+ Fruit count"), each adding a row with its unit filled in. The last chip, "+ Other…", adds a row whose name is typed. A size (height, width, stem width) takes only a length unit (mm, cm, m, in, ft); a count is always in count, with nothing to choose; a typed one takes any unit from the unit sheet. A saved observation lists its measurements in that same order, then any others by name.
- The date and time can't be in the future or before the planting's day. Values are 0 or more, a `count` is a whole number, and a metric appears once.
- A planting can't be dated after today, but one saved before that rule might be. It can't have observations until its day comes, so the form says so as it opens, rather than refusing each date.
- Mistakes show next to their field and keep everything entered. Photos are sent first and the observation is saved with them in one request, so it's saved whole or not at all. Trying again doesn't send the photos again.
- Success goes back to the planting, which says "Observation added." and lists its observations, most recently observed first. Each shows its measurements as rows divided by thin lines, the name on the left and the value on the right with its unit quieter ("Height   **18** cm"). Up to three show whole; with more, the first three show with "Show all N measurements". Opened, the list grows to about six rows and then scrolls inside, with a thin line above and below to mark its edges. Then its notes cut to three lines with More, and its photos on one line.
- Each observation card has a quiet **Edit** at the end of its heading for anyone with `edit_planting`, and for whoever recorded it while they still have `add_observation`. Edit opens the same form, filled in, and saves only what changed, saying "Changes saved."; its photos can be deleted there (in the full-size view) but not added. **Delete observation** sits at the very bottom of that screen, asks to confirm in place, then removes it with its measurements and photos, goes back to the planting, and says "Observation deleted."
- Growth stages aren't part of the observation form. They are marked on their own (below).

**Growth stages** (milestones), shown on the planting as a timeline from Planted to Crop completed:

- Only the stages that fit the planting's crop type and how it was started are shown. Reached ones have their date; the rest have a one-line description of what to look for, such as "First shoot breaks through the soil", or what reaches them, such as "Reached by recording a harvest".
- The stages are dots joined by a line. A reached stage's dot is filled green, and so is the line between two reached stages. A stage reached while the planting is open, by marking it or by coming back after recording a harvest, fills in: the line grows down to it, then its dot fills, one stage after another. Under Reduce Motion they fill at once.
- Anyone with `add_milestone` taps a stage to come to mark it reached, with a date that starts at today. The stages before it that weren't marked yet are marked with it, on the same date, so a plant never skips a stage; only the stage marked pops up. The educator or student decides when a stage is reached by looking at the plant; the app never decides from dates or measurements.
- Tapping a reached stage marked by hand offers Unmark, for mistakes. It also unmarks the later stages marked by hand, and the question names them all ("Unmark True leaves and Growing?"). Once the planting has been harvested, Unmark goes away until its harvests are deleted. Planted, First harvest, Continued harvest, and Crop completed follow the planting and its harvests, so they can't be marked or unmarked by hand, and say why. First harvest is reached by recording a harvest and Continued harvest by a second (not for root crops). They move or go away again when harvests are re-dated or deleted. The first harvest also marks the stages before it that weren't marked yet, on its date, and they stay if the harvest is deleted.
- **Celebration:** when someone opens a planting that reached a stage since they last looked, a short message pops up once, for the latest stage, after the timeline has filled in. The person who marks a stage sees it straight away. Everyone who can view the planting gets it, including Viewers and students. Each comes with a burst of confetti from behind its check mark; First harvest, Continued harvest, and Crop completed also fire confetti cannons from the bottom corners of the screen. No confetti under Reduce Motion.

| Stage             | Message                                                      |
| ----------------- | ------------------------------------------------------------ |
| Planted           | Your garden journey begins! Your plant is in the ground.     |
| Sprouted          | It's growing! Your first sprout has emerged!                 |
| True leaves       | Look at those leaves! Your plant is growing stronger!        |
| Growing           | Your plant is settling in and growing strong!                |
| Flowering         | Flowers are blooming! Fruit may be on the way.               |
| Fruiting          | Fruit is forming! Keep up the great care.                    |
| First harvest     | You did it! Your hard work has produced a harvest!           |
| Continued harvest | Another harvest! Your plant keeps on giving.                 |
| Crop completed    | What a season! You grew this plant from start to finish.     |

The messages for Sprouted, True leaves, and First harvest are the client's own.

## 5. Organizations

```text
Organizations
├── My organization → organization detail (Gardens | Classes, for educational organizations)
├── Public organization → Join
├── Join with code or link → confirm → organization detail (or, with a class code, the class page)
└── Create organization
    ├── Incomplete form → inline errors
    └── Created → "You're the owner of this organization." → Continue → organization detail
```

- Organization statistics cover only the selected organization.
- The organization page shows a "This month" strip: how many harvests, observations, and new plantings its gardens have had since the 1st, counting only gardens the person can see. Counts only, since harvests come in many units. It's left out while all three are zero.
- The creation form sets the name, description, whether it's educational, and an optional member limit.
- Managers can view members, change roles and garden access, create and revoke invites, and remove members, but only for people below them. The owner can do all of this to anyone, and can make another member the owner. The owner can't leave until they do. (Overruled 2026-11-10: this was "the last manager can't leave or be demoted".)
- Invalid or expired invites, and full organizations, show a clear error.
- Opening an invite never joins by itself: the person sees the organization and their role, then chooses Join or Not now. A class code shows the class, its organization and educators, and that they'll join as a student.
- Someone already in the organization goes straight to it, with "You're already a member of …".
- The organization page's top bar opens the organization's own page: a gear for people who manage it, an ⓘ for everyone else. That page lists Members, Invites, and Organization settings for the roles that can use them, then what the organization is and the person's role, then Leave at the bottom (after a confirmation). People who can invite also get an invite button in the top bar. While they're the only member, the organization page also shows a line with an Invite people link.
- The owner sees Leave greyed out, with the reason: they must make someone else the owner first.
- Anyone can leave from the organization's details page, after a confirmation, and can come back with an invite.

## 6. Profile and sign out

```text
Profile
├── Privacy
│   ├── Camera → asks the phone for access, or opens the app's page in Settings
│   └── Delete account → explanation and password, in a sheet
│       ├── Cancel         → Privacy
│       └── Delete account → Landing (signed out)
└── Sign out → confirmation dialog
    ├── Cancel   → Profile
    └── Sign out → Landing
```

The sign-out confirmation uses a destructive (red) action next to a neutral Cancel.

Privacy shows the camera's permission status (the only permission the app asks for; photos are chosen with the phone's own picker, which needs none). Delete account is a red button at the bottom of Privacy. It opens a sheet with an explanation of what deletion does, a password field, and Delete account and Cancel. Someone who owns an organization is told to transfer it first.

## 7. Classes (educational organizations)

An educational organization's page has a segmented control under its name: **Gardens** | **Classes**. A class groups people and the organization's gardens; it never changes who can access a garden.

```text
Organization → Classes
├── My classes (everyone)  |  All classes, Archived (people who can teach)
├── Join a class with a code (under My classes) → Join with code → confirm → class page
├── + New (Managers) → name, section?, description?, card colour → class created → class page
└── Class → class page (banner in the class's colour; name, section, students, description;
    │   Activities | Gardens, shown on the page; the top bar's gear (educators, Managers) or ⓘ
    │   (everyone else) opens the class's own page: People, Invite students, Class settings, About)
    ├── Activities → folding groups, like Canvas: Overdue (only when there is any, most recently
    │   due first), Upcoming (soonest first; drafts too for educators and Managers), Closed
    │   (folded), Archived (folded; educators and Managers). Students see their own status on
    │   each; educators and Managers see "N of M handed in"
    │   ├── + New (educators, Managers) → title, instructions, due date and time, garden/bed/planting?,
    │   │   requirements (observations, measurements of a metric, photos, each "at least N")
    │   │   → Publish, or Save as draft → activity page
    │   └── Activity → instructions, due date, where, what to submit
    │       ├── Edit (educators, Managers) → only what changed is saved, "Changes saved."
    │       ├── Publish | Close to new work | Reopen | Archive → confirm | Bring back
    │       ├── Delete draft → confirm → back to the list
    │       ├── Students (educators, Managers): counts, then each student as Submitted, Late,
    │       │   Missing, or Not yet submitted
    │       │   └── A student who has handed in → their work (below), with their other versions
    │       └── Your work (students): status, then Start my work | Carry on with your draft |
    │           Open version N
    │           ├── Start my work → choose the planting (fixed by a planting link; else from the
    │           │   linked bed, garden, or the class's gardens) → draft
    │           └── Work (a version) → requirements with progress ("height (cm): 1 of 2"), planting,
    │               observations, photos
    │               ├── Draft: tick own observations of the planting | + Record → observation
    │               │   form → back to tick it | Choose or Take photos (up to 10) | Remove photo
    │               ├── Hand in → "Handed in. Your teacher can see it now." (or what's still needed)
    │               ├── Throw away draft → confirm → back to the activity
    │               ├── Withdraw → confirm → "Work withdrawn."
    │               └── Start a new version → choose the planting (the last one's first) → draft
    │                   with the last version's photos, and its observations if same planting
    ├── Gardens → open a garden
    │   ├── "N students can't record here" → Change who can access it (Managers) → garden access
    │   ├── Add gardens (Managers) → tick gardens → added
    │   └── Edit (Managers) → × on a garden → confirm → taken off  |  Done
    ├── People → Educators, then Students (students only for the class's educators and Managers)
    │   ├── Add students (educators, Managers) → tick members → added
    │   ├── Add educators (Managers) → tick Managers or Contributors → added
    │   └── Edit → × on a person → confirm → removed  |  Done
    ├── Invite students (educators, Managers) → expiry, uses allowed → code to share | Share | Revoke → confirm
    └── Class settings (educators, Managers)
        ├── Edit → saved
        ├── Archive → confirm → students stop seeing it  |  Bring the class back
        └── Delete (Managers) → confirm → back to the organization
```

- Students see only their own active classes. Teachers who don't teach a class can open it and see its details, educators, and gardens, but not its students.
- A garden on a class gives its students no access. When some can't record observations there, the class's educators and Managers are told, and Managers can go straight to the garden's access page.
- A class code only works for members of the class's organization. Someone outside it is told to join the organization first; an archived class's codes say so, and work again once it's brought back.
- Later stories add parts to the class's own page (such as files), or a segment on the class page.
- The class page follows the organization page: no pills or badges. An archived class says "Archived" under its name, and a class card says the person's place on its own line ("You're an educator"). The class page doesn't list its educators, since that list can grow long; People does.
- An activity goes to every student in the class; there's no choosing students. A draft is only seen by the class's educators and Managers. Publishing needs a requirement and a due date still to come. Once a student has started, Edit shows its requirements and garden but can't change them.
- The garden choice offers the class's gardens the person can see, then that garden's beds, then the bed's unfinished plantings. A student who can't open the garden is told to ask a Manager.
- A student's work is one draft at a time. Only their own observations of the chosen planting can be included, and recording one needs permission to add observations in that garden. A closed activity takes no new work, but a draft can still be thrown away. Late work is accepted while the activity is open.
- Educators and Managers see only handed-in versions, never drafts, and see the included observations, measurements, and photos even when they can't open the garden.

> **Overruled (2026-11-12):** this used to be "Classroom Mode", a switch on Profile that replaced the tabs with Home | Classrooms | Gardens | Profile, with Overview | Assignments | Resources | People tabs on each classroom. Classes now live on their organization's page.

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
| Create organization | Created                   | "You're the owner" success dialog      |
| Join organization   | Invalid, expired, or full | Clear error                            |
| Join organization   | Too many wrong codes      | Asked to wait a minute                 |
| Join organization   | Joined                    | Success banner                         |
| Leave organization  | Requested                 | Destructive confirmation               |
| Leave organization  | The owner                 | Leave greyed out, with why             |
| Leave organization  | Left                      | Success banner                         |
| Open link           | Signed out                | Says what signing in is for            |
| Delete garden/bed   | Requested                 | Destructive confirmation, at the bottom of editing |
| Join class          | Not in the organization   | Clear error naming the organization    |
| Join class          | Class archived            | Clear error                            |
| Join class          | Joined                    | Success banner on the class page       |
| Create class        | Missing name              | Inline field error                     |
| Archive class       | Requested                 | Confirmation                           |
| Delete class        | Requested                 | Destructive confirmation               |
| Sign out            | Requested                 | Destructive confirmation               |

Every error pairs color with an icon and text (see [ui-spec.md](ui-spec.md)).

## 9. Links while signed out

A bed's QR label and an invite link can both arrive while nobody is signed in. They come back to where they were going:

```text
Link opens, signed out
→ remembers the page → landing page, saying "Log in or create an account to accept this invite."
→ Log in or Sign up, with the same message
→ the page the link was opening
```

- The app remembers the place, not the action: an invite still asks for confirmation, and a bed still needs permission to see it.
- The message is generic, because a bed's or organization's name is private until the API knows who is asking.
- The remembered page is forgotten once opened, on sign-out, and after a day.
- Only pages listed in `mobile/src/lib/pending-destination.ts` can be remembered. To add a new kind of link, list it there and wrap its route in `RequiresSignIn`.

## Open questions

1. **Bed layout.** A bed is shown as a grid of spaces, up to 13 by 13, and each unfinished planting takes one. (Overruled 2026-11-10: this was a garden's grid of beds.) Still open: a "bed full" state.
2. **Classroom discussions.** Answered (2026-11-12): discussions will be a forum for a whole organization, not per class, and come later.
3. **Joining public organizations.** Does Join add the user immediately, or send a request for a manager to approve? Today the data model only supports joining by invite.
4. **Student side of classes.** Answered (2026-12-01): students hand in work on activities as described in section 7 (Feature 8 Stories 5 and 6).

## Harvest reports

Open **Harvest reports** at the bottom of Statistics. Reports use the garden selected in
Statistics. When Statistics shows All gardens, choose a garden on the Reports screen. The
new personal garden import is available even without selecting an existing garden.

For export, choose inclusive planting start and end dates and select CSV or XLSX. The garden
name appears on the first row. Each planting in the range has one row, with all fruiting harvests
in date order and the earliest harvest for other crops. A separate Beds section includes empty
beds and their grid dimensions. The app shows progress and offers share or download controls.

To import, choose **New personal garden** or select a garden you can replace. Choose a CSV or
XLSX report to preview the incoming records, any validation errors, and the removals that
replacement would make. **Create Garden** uses the workbook name for a new private garden.
**Replace Existing Garden** opens a warning with an explicit choice to proceed or cancel.
Replacement applies to the entire garden. Beds, plantings, and harvests omitted from the workbook
and their attached data will be removed. The existing garden name, identity, and sharing remain.

## Statistics: personal garden analytics

1. Open Statistics: Harvests, all personal gardens/crops, newest matching planting, last 30 days.
2. What's charted is named in one line under Harvests | Growth: the planting and where it grows, or for growth the crop, garden, and how many plantings. **Change** opens a popup listing Garden, Crop, and Planting as rows; tapping one shows its searchable options in the same popup, with Back to the rows and Done to close. Loading more never truncates choices.
3. The chart sits on a plain white band running edge to edge below that line, its parts split by thin lines rather than cards. Its title is also its menu: Running total or Per day for harvests, the measurement's name for growth, starting with a capital ("Height"). Right above the chart, the time range is a row of short text buttons (1W, 1M, 3M, 1Y; screen readers hear "Last 7 days" and so on), the chosen one filled, ending in a calendar button for a validated custom range. The range's dates are shown above the chart. Weeks start Sunday.
4. On Harvests, show one planting's graph at a time; use the searchable planting selector to switch plantings (Load more reaches later choices). The graph defaults to its most frequently recorded weight unit across all harvests, with alphabetical ties. Convert other weights to match; allow a g/kg/oz/lb override, resetting to the planting's default when switching plantings. Heads, bunches, and other non-weight harvests are excluded with an explanation. Switch between the in-period cumulative total and per-period bars. The cumulative line continues across empty periods; dots appear only when the total changes, while the arrows and the list of values include only buckets with an actual harvest amount. Two figures lead in large type above the graph: the total harvested in the period and how many harvests it comes from, with the unit ("Unit, g ⌄") at the end of their row. A huge figure is shortened ("1.2M kg") and shrinks to fit its line. Bars fill most of their slot, so a few harvests still read as bars. Harvest details and listed values use at most two decimal places; vertical-axis labels use at most one.
5. On Growth, choose one crop and up to three planting batches, then a recorded measurement (from the title) and compatible unit (at the end of the dates line). Measurements are offered in the observation form's order (height, width, stem width, leaf count, flower count, fruit count, then the rest by name). Each planting is listed once under it with its line's style (solid, dashed, dotted), its latest value, and its change in the period.
6. Select a plotted value, or step through them with the filled ‹ › buttons either side of the box showing the selected value (each greys out at the first or last value rather than wrapping around): when ("Jan 3", with the year only when it isn't this year), the amount, and the running total (or the planting, when there are several), all on one line. **List all values** lists every value the same way, with the full date ("January 3, 2026"), divided by thin lines; screen readers hear each as a full sentence, which is also how they read the graph. The selected point or bar is highlighted with a small box above it showing the plotted value in the displayed unit: the running total on the cumulative graph, or the bucket harvest amount on bars.
7. Refresh on return to the tab or by pulling the page down. Retry failures; changing selections cancels stale responses.

No personal gardens offers Create a garden. No plantings offers Open garden/Gardens. No measurements or
harvest weights suggests another range or recording a weight. Each harvest graph offers its planting's recording action when empty; exactly one selected growth planting also offers the respective recording
flow. Organization/public gardens are not part of Statistics in this release. Check-ins, streaks,
exports, lifetime totals, and inferred trend messages are outside this feature.

On Statistics ? Harvests, **Compare yield** opens for the selected planting. It shows all recorded
harvests for that planting in the chosen unit and reports the count of incompatible harvests.
With no harvests, it asks the user to record one first.

- Choose **Manual expectation** to enter a positive amount in a compatible unit. The expectation
  is used for the comparison only.
- Choose **Previous yield** to select an earlier planting of the same crop with at least one harvest,
  regardless of planting status, in a garden the user can see in their garden lists.
- **Compare** displays the baseline and current minus baseline, with up to two decimal places for
  each amount and the difference. Invalid amounts and incompatible or unavailable baselines show
  an error so the user can fix the selection and retry.
