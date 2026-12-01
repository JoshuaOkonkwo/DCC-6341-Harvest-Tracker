# UI Spec

Harvest Tracker's visual language: green and white, calm, and consistent across garden, community, and classroom features.

All sizes are React Native density-independent units (written as px).

## Principles

- **Botanical:** green leads the hierarchy; soft green surfaces support it.
- **Approachable:** rounded shapes and direct, encouraging language.
- **Purposeful:** readable labels, useful context, and one clear next action per screen.

## 1. Color

Use colors by role, not as interchangeable decoration.

### Core

| Color            | Hex       | Usage                                             |
| ---------------- | --------- | ------------------------------------------------- |
| Primary forest   | `#173B2A` | Primary headings, key values, and brand text      |
| Deep green       | `#28533B` | Feature cards, selected text, and green messaging |
| Action green     | `#3F7B59` | Primary buttons, links, toggles, and avatars      |
| Supporting green | `#5E9270` | Supporting botanical detail                       |
| Leaf green       | `#79A987` | Secondary botanical accents                       |
| Secondary text   | `#6A7D72` | Descriptions and helper text                      |
| Subtle icons     | `#91A198` | Inactive navigation and chevrons                  |

### Borders and highlights

| Color             | Hex       | Usage                           |
| ----------------- | --------- | ------------------------------- |
| Border            | `#DDE8DF` | Fields, cards, and dividers     |
| Supporting border | `#BFD3C3` | Dashed photo-upload outlines    |
| Green highlight   | `#CDE5D0` | Eyebrows on deep-green surfaces |
| Selected green    | `#DCEEDB` | Active pills and success marks  |

### Surfaces

| Color           | Hex       | Usage                                      |
| --------------- | --------- | ------------------------------------------ |
| Page background | `#F3F8F2` | App canvas behind cards                    |
| Pale green      | `#EDF6EC` | Form fills, icon surfaces, and notes       |
| Soft green      | `#EAF4EC` | Supporting surfaces and copy on deep green |
| White           | `#FFFFFF` | Cards, dialogs, and text on action green   |
| Photo backdrop  | `#000000E6` | Black at 90% behind a full-size photo, so its colours read true |

### Information and warning

| Color               | Hex       | Usage                             |
| ------------------- | --------- | --------------------------------- |
| Information         | `#416B78` | Informational text and icons      |
| Information surface | `#E8F1F5` | Informational icon and note fills |
| Warning text        | `#7A6030` | Caution messaging                 |
| Warning accent      | `#A66B2C` | Warning icons and emphasis        |
| Warning surface     | `#F7EEDC` | Warning containers                |
| Pale warning        | `#FFF3DD` | Gentle caution backgrounds        |

### Error and destructive

| Color              | Hex       | Usage                                |
| ------------------ | --------- | ------------------------------------ |
| Error text         | `#8F3F37` | Invalid values and recovery guidance |
| Destructive accent | `#A24B43` | Destructive text and actions         |
| Error outline      | `#B85448` | Invalid-field borders and icons      |
| Error border       | `#E9B7B0` | Supporting error borders             |
| Error highlight    | `#FADFD9` | Error emphasis surfaces              |
| Error surface      | `#FBE9E6` | Error message containers             |
| Invalid-field fill | `#FFF3F0` | Invalid input backgrounds            |

### Rules

- Success uses green with dark-green text.
- Pair pale state fills with their darker message color.
- Never use color as the only cue — add a label or icon.
- Reserve red for errors and destructive actions.

## 2. Typography

Use the app's typeface consistently. Body copy is sentence case; hierarchy comes from weight and size.

| Role                  | Size and treatment                          | Example                  |
| --------------------- | ------------------------------------------- | ------------------------ |
| Onboarding title      | 32 px; line height 1.14                     | Create your garden space |
| Dialog title          | 24 px; bold 700                             | Organization created     |
| Page title            | 22 px; medium 500                           | Educator dashboard       |
| Summary value         | 22 px                                       | 12 lb                    |
| Brand/feature heading | 20 px                                       | A focus area             |
| Form introduction     | 18 px; bold 700                             | What are you growing?    |
| Section heading       | 16 px; bold 700                             | Today at a glance        |
| Body and field value  | 14 px; line height 1.5                      | Supporting copy          |
| Settings title        | 14 px; medium 500                           | Notifications            |
| Form label            | 13 px; semibold 600                         | Plant name               |
| Supporting text       | 12 px                                       | Updated 2 days ago       |
| Helper and badge      | 11 px; line height 1.4                      | Validation guidance      |
| Eyebrow               | 11 px; bold, uppercase, 0.7–0.8 px tracking | THIS WEEK                |
| Navigation label      | 10 px; bold 700 when selected               | Home                     |

## 3. Buttons and controls

| Control          | Spec                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| Primary button   | 56 px high, 16 px radius, 16 px bold label, `#3F7B59` background, white text, optional soft green shadow |
| Secondary button | 48 px high, 16 px radius, 14 px semibold label, white background, `#DDE8DF` border, `#28533B` text      |
| Destructive      | Same shapes, using the error and destructive colors                                                     |
| Back control     | 44 × 44 px, 14 px radius                                                                                |
| Pill             | Edit controls and status labels (e.g. **Edit**, **1 active**)                                           |
| Link             | Action green                                                                                            |
| Toggle (on)      | 44 × 26 px action-green track, 20 px white handle, 3 px inset                                           |

Use the primary button for the main task on a screen; keep secondary actions quieter.

## 4. Cards and navigation

| Card           | Spec                                                                                                  | Use for                                   |
| -------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Everyday card  | White, 16 px radius, 16 px padding, 12–14 px icon-to-text gap, optional `#DDE8DF` border and soft shadow | Everyday information (garden snapshot)    |
| Feature card   | Deep green, 24 px radius, white headings, soft-green supporting text, subtle ambient circles          | A focus area                              |
| Class card     | The class's colour, 16 px radius, white name and student count, a white role badge                   | A class in a list                         |
| Community card | Organization name, the person's role badge, member count, the gardens they can work in or only view, and what they last recorded there | The organization most recently active in |

### Tab bar

- The page's background colour, solid on every page, with no line on top. Before iOS 26 it would otherwise turn see-through at the end of a page; on iOS 26 and later the system draws its own floating glass bar.
- Selected item: `#DCEEDB` pill, dark-green icon, bold label. Inactive items: `#91A198`.
- **Personal tabs:** Home, Gardens, Statistics, Organizations, Profile.

### Headers and refreshing

- **Headers:** a forest-green title, an action-green back arrow with no label beside it, and no line
  underneath (`headerOptions` in `components/ui/screen-header.tsx`).
- **Pull to refresh:** pages that show records (lists, and garden, bed, planting, organization, and
  class pages) refresh when pulled down, with the platform's own spinner in action green, the
  colour of the loading spinner. Forms and in-page editing don't, so a pull can't discard what
  someone typed. Coming back to a page still refreshes it silently.

### Class colours

A class picks one card colour: green `#3F7B59`, teal `#2C6B6E`, blue `#365D8C`, indigo `#4A4D8A`, plum `#6B4573`, rose `#8C4558`, amber `#80561D`, or slate `#4C5A63` (`mobile/src/features/classrooms/colors.ts`). Each keeps white text at 5:1 contrast or better. The class page's header and the class's card use it. The colour picker is a row of round swatches announced as a radio group, with a tick on the chosen one, so it never relies on colour alone.

### Bed grid

A bed shows its unfinished plantings on a grid of up to 13 by 13 cells (`features/plantings/planting-grid.tsx`), or as a list.

- **Spot names:** a cell is named like a well in a seed tray, a row letter then a column number, so row 2, column 3 is "B3" (`cellName` in `features/plantings/format.ts`). Letters run down the grid's left side and numbers along its top, in 11 px semibold `#91A198`, hidden from screen readers since each cell's label names its spot. The planting list shows the name as a small tag at the end of each card's heading (`#6A7D72` on `#EDF6EC`, `#DDE8DF` border, 6 px radius), and the planting page shows it as its Spot.
- **Cells:** square, 4 px apart, 10 px radius. A cell is never smaller than 44 px (the touch target), so a grid too wide for the screen scrolls sideways instead of shrinking, with a "Scroll sideways" hint.
- **A planting:** a white card with a 1.5 px `#3F7B59` border and a soft shadow, and its crop in bold dark green, up to two lines. A screen reader hears "Open Tomato, B3".
- **An empty cell:** no fill and a dashed `#BFD3C3` outline. Where the person can add plantings it shows a green "+" and is pressable ("Add planting at B3"); otherwise its outline is `#DDE8DF` and it is plain.
- **Arranging** (`features/plantings/arrange-grid.tsx`): plantings wiggle gently, not under Reduce Motion. A chosen planting gets a 3 px `#28533B` border, and the cell a drag is over gets a `#DCEEDB` fill. Each planting has a round red × badge on its corner to delete it.
- Position is never shown by colour alone: every cell has a text label for screen readers, and a planting's crop is on the cell.

## 5. Forms and validation

Labels sit outside fields. Mark optional fields, keep entered values after errors, and explain how to fix each error.

| Field type          | Spec                                                     |
| ------------------- | -------------------------------------------------------- |
| Garden data fields  | 44 px high, 14 px radius, 13 px semibold label, 14 px value; notes area 64 px high, growing to 160 px (about seven lines) and then scrolling inside |
| Account fields      | 56 px high, 16 px radius, label plus supporting guidance |
| Invalid input       | `#FFF3F0` fill, `#B85448` outline and icon, `#8F3F37` message |
| Amount with a unit  | One garden data field: the number, a 1 px `#BFD3C3` divider, then the unit button (14 px semibold, with a ▾). With no unit chosen it says "Unit" in `#91A198`. It opens the unit sheet: the standard units in labelled groups, then recent, this garden's, and other gardens' units, and a search that can add a new one. The chosen unit is ticked on `#DCEEDB` |

Error messages are specific and actionable — e.g. "Use at least 8 characters with an uppercase letter, lowercase letter, and number." Always pair error styling with an icon and text, and keep the next action visible.

**The keyboard never covers the field being typed in.** Put fields on a `Screen` (it scrolls the focused field above the keyboard) or in a `Sheet` (it moves up when the keyboard opens). A text field placed anywhere else, such as a custom modal or a fixed bottom bar, must handle the keyboard itself; check it on a phone.

## 6. Success dialogs

Confirm the result, explain what it means, and offer one way forward — no competing actions.

- **Surface:** 342 × 342 px, white, 24 px padding, 24 px radius, `#DCEEDB` border, over a `#173B2A99` scrim.
- **Success mark:** 68 × 68 px `#DCEEDB` circle with an action-green check.
- **Content:** 24 px bold title, 16 px semibold outcome line, supporting context below.
- **Action:** one 56 px primary button.
- **Confetti** (optional, for a celebration such as a growth stage): about 50 small pieces in the greens above burst from behind the success mark and fall away over about 2 seconds. For a big moment, such as a harvest, two cannons then fire from the bottom corners of the screen, arcing about halfway up. It's decoration only, never blocks a tap, and isn't shown under Reduce Motion.

Example: **Organization created** — "You're the owner of this organization." — **Continue**

### Toasts

A short success message after saving and going back, such as "Changes saved." after editing a planting (`components/ui/toast.tsx`). It appears 8 px below the status bar, over the screen and its header, so it's seen however far the screen is scrolled. It looks like a success note with a soft shadow, fades in, stays 2.5 seconds, and fades out. It never takes taps, and screen readers announce it. Errors never use a toast: they stay on the screen until the person acts on them.

## 7. Imagery and icons

- **Long text:** a record's notes (planting, observation, harvest) and the description on a garden, bed, class, or organization page show three lines, then **More** in action green (white on a class's coloured header) to read the rest and **Less** to fold it (`components/ui/expandable-text.tsx`). Notes are main text (`#173B2A`), since they're the record's own words. On list cards, a description stops at two lines.
- **Photos** sit inside rounded content surfaces. Names, dates, and actions go outside the image, never on top of it. The one exception is the "+N" tile below, whose count sits on the dimmed photo. The upload prompt reads "Add a photo — Choose from library or take a photo."
- **Saved photos** use two shared layouts (`features/photos/`), and any photo opens the full-size view:
  - **Photo row,** for a record's card (observations, harvests): 72 px squares on one line. When they don't all fit, the last place shows the next photo dimmed (`#173B2A99`) with "+N" in white, counting every photo not shown, so it never says "+1". "+N" opens a full-screen page of all the record's photos, three across; only tapping a photo opens the full-size view.
  - **Photo grid,** for where photos are the subject: three across, 6 px apart. The planting page previews three rows; past nine photos the ninth tile is "+N" and opens the planting's Photos page, which shows them all. A harvest's edit page shows all its photos (at most 10). A planting holds at most 50 photos of its own; at 50, "Add a photo" gives way to a note saying so.
  - **Full-size view:** one photo at a time over the page on black at 90% (`#000000E6`), neutral so a photo's colours read true, swiped sideways, "3 of 7" at the top with Close, and the caption below. Those allowed to delete the photo get a trash button at the top. It asks to confirm in the app's usual white confirmation, on a sheet that slides up over the bottom of the view (not under Reduce Motion), so the photo doesn't move. Deleting a saved photo happens only here, including the photos of observations and harvests. Who may delete is the same everywhere: anyone with `edit_planting`, or whoever added the photo.
- **Icons** use the app's existing line-icon set (sprout, leaf, camera, profile, reminder, date). Green icons sit on pale-green rounded surfaces; subtle icons mark inactive navigation and form context.
- **Identity and decoration:** initials represent accounts. Ambient circles and small botanical ornaments are decorative and must never look like controls.
