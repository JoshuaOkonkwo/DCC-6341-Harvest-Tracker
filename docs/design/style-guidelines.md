# Harvest App Style Guide

> A gentle place to grow. A clear system to build from.

Harvest’s green-and-white visual language connects garden care, community, and classroom learning in one calm product experience.

## Brand Principles

- **Botanical:** Green leads the hierarchy; soft green surfaces support it.
- **Approachable:** Rounded shapes and direct, encouraging language.
- **Purposeful:** Readable labels, useful context, and one clear next action.

---

## 1. Color Palette

Use colors by their role rather than as interchangeable decoration.

### Core Colors

| Color            | Hex       | Usage                                             |
| ---------------- | --------- | ------------------------------------------------- |
| Primary forest   | `#173B2A` | Primary headings, key values, and brand text      |
| Deep green       | `#28533B` | Feature cards, selected text, and green messaging |
| Action green     | `#3F7B59` | Primary buttons, links, toggles, and avatars      |
| Supporting green | `#5E9270` | Supporting botanical detail                       |
| Leaf green       | `#79A987` | Secondary botanical accents                       |
| Secondary text   | `#6A7D72` | Descriptions and helper text                      |
| Subtle icons     | `#91A198` | Inactive navigation and chevrons                  |

### Borders and Highlights

| Color             | Hex       | Usage                           |
| ----------------- | --------- | ------------------------------- |
| Border            | `#DDE8DF` | Fields, cards, and dividers     |
| Supporting border | `#BFD3C3` | Dashed photo-upload outlines    |
| Green highlight   | `#CDE5D0` | Eyebrows on deep-green surfaces |
| Selected green    | `#DCEEDB` | Active pills and success marks  |

### Page and Card Surfaces

| Color           | Hex       | Usage                                      |
| --------------- | --------- | ------------------------------------------ |
| Page background | `#F3F8F2` | App canvas behind cards                    |
| Pale green      | `#EDF6EC` | Form fills, icon surfaces, and notes       |
| Soft green      | `#EAF4EC` | Supporting surfaces and copy on deep green |
| White           | `#FFFFFF` | Cards, dialogs, and text on action green   |

### Information and Warning

| Color               | Hex       | Usage                             |
| ------------------- | --------- | --------------------------------- |
| Information         | `#416B78` | Informational text and icons      |
| Information surface | `#E8F1F5` | Informational icon and note fills |
| Warning text        | `#7A6030` | Readable caution messaging        |
| Warning accent      | `#A66B2C` | Warning icons and emphasis        |
| Warning surface     | `#F7EEDC` | Warning containers                |
| Pale warning        | `#FFF3DD` | Gentle caution backgrounds        |

### Error and Destructive States

| Color              | Hex       | Usage                                |
| ------------------ | --------- | ------------------------------------ |
| Error text         | `#8F3F37` | Invalid values and recovery guidance |
| Destructive accent | `#A24B43` | Destructive text and actions         |
| Error outline      | `#B85448` | Invalid-field borders and icons      |
| Error border       | `#E9B7B0` | Supporting error borders             |
| Error highlight    | `#FADFD9` | Error emphasis surfaces              |
| Error surface      | `#FBE9E6` | Error message containers             |
| Invalid-field fill | `#FFF3F0` | Invalid input backgrounds            |

### Color Usage Principles

- Success uses green with readable dark-green text.
- Pair pale state fills with their darker message color.
- Add a label or icon so color is not the only cue.
- Reserve red for errors and destructive actions.

---

## 2. Typography

Quiet page titles, confident section headings, and compact supporting details create a clear hierarchy.

Use the existing app typeface consistently.

| Role                 | Size and Treatment             | Example                  |
| -------------------- | ------------------------------ | ------------------------ |
| Onboarding title     | 32 px; line height 1.14        | Create your garden space |
| Dialog title         | 24 px; bold, 700               | Organization created     |
| Page title           | 22 px; medium, 500             | Educator dashboard       |
| Form introduction    | 18 px; bold, 700               | What are you growing?    |
| Section heading      | 16 px; bold, 700               | Today at a glance        |
| Body and field value | 14 px; body line height 1.5    | Supporting copy          |
| Form label           | 13 px; semibold, 600           | Plant name               |
| Helper and badge     | 11 px; helper line height 1.4  | Validation guidance      |
| Navigation label     | 10 px; bold, 700 when selected | Home                     |

Additional observed treatments:

- Brand and feature headings: 20 px.
- Summary values: 22 px.
- Supporting interface text: 12 px.
- Settings titles: 14 px, medium, 500.
- Uppercase eyebrows: 11 px, bold, with 0.7–0.8 px letter spacing.

### Typography Guidelines

- Keep body copy in sentence case.
- Allow multi-line messages to wrap naturally.
- Separate labels, values, and helper messages visually.
- Use weight and scale to communicate hierarchy.

---

## 3. Buttons and Controls

Use action green for the main task. Keep secondary actions quieter, with clear labels and familiar icon cues.

### Primary Button

- Height: 56 px.
- Corner radius: 16 px.
- Label: 16 px, bold.
- Background: `#3F7B59`.
- Text: `#FFFFFF`.
- Optional soft green-tinted shadow.

Example: **Add plant**

### Secondary Button

- Height: 48 px.
- Corner radius: 16 px.
- Label: 14 px, semibold.
- Background: `#FFFFFF`.
- Border: `#DDE8DF`.
- Text: `#28533B`.

Example: **Sign out**

Destructive confirmation actions use the red palette.

### Compact Actions

- Back control: 44 × 44 px, with 14 px corners.
- Edit controls and status labels use pill shapes.
- Links use action green.

Examples: **Edit**, **1 active**, **View insights**

### Toggle — On State

- Track: 44 × 26 px.
- Handle: 20 px.
- Handle inset: 3 px.
- Track color: action green.
- Handle color: white.

Only the on state is documented in the referenced Profile screen.

---

## 4. Cards and Navigation

White cards organize everyday information. Deep-green cards identify a focus or current community.

### Everyday Card

- White background.
- 16 px corner radius.
- 16 px padding.
- 12–14 px gaps between icons and copy.
- Optional `#DDE8DF` border.
- Optional soft forest-tinted shadow.

Example content:

**Garden snapshot**  
Backyard  
1 plant · 8 open spaces · Basil added today  
Open

### Feature Card

- Deep-green background.
- 24 px corners.
- White headings.
- Soft-green supporting text.
- Restrained ambient circles.

Example:

**Classroom Mode**  
Grow learning alongside your garden.  
Connect classroom work, student evidence, and living crops.

### Community Card

- Deep-green background.
- 16 px corners.
- Clear organization name and membership context.

Example:

**Greenfield Community**  
Neighborhood gardens growing better together.  
48 members · 6 gardens

### Personal App Navigation

Items:

1. Home
2. Gardens
3. Statistics
4. Organization
5. Profile

Navigation styling:

- White bar, 78 px high.
- Green top divider.
- Selected item: `#DCEEDB` pill, dark-green icon, and bold label.
- Inactive items: `#91A198`.

### Classroom Navigation

Items:

1. Home
2. Classrooms
3. Gardens
4. Profile

Use compact 11 px text items.

---

## 5. Forms and Validation

Keep labels outside fields. Clearly identify optional content, preserve entered values, and explain how to recover from errors.

### Garden Data Fields

- Field height: 44 px.
- Corner radius: 14 px.
- Label: 13 px, semibold.
- Value: 14 px.
- Notes area: 64 px high.

Example fields:

| Field        | Example              |
| ------------ | -------------------- |
| Plant name   | Basil                |
| Variety name | Genovese             |
| Date         | May 12, 2026         |
| Notes        | Add notes (optional) |

### Account Fields

- Field height: 56 px.
- Corner radius: 16 px.
- Clear labels and supporting guidance.

### Invalid Input

- Fill: `#FFF3F0`.
- Outline and icon: `#B85448`.
- Error guidance: `#8F3F37`.

Example password message:

> Use at least 8 characters with an uppercase letter, lowercase letter, and number.

### Validation Principles

- Keep labels, values, and helper messages distinct.
- Pair error styling with an icon and actionable copy.
- Do not rely on a colored outline alone.
- Keep the next action visible.
- Make the required correction specific.

---

## 6. Success Dialogs

Confirm the result, explain what it means, and offer one clear way forward.

### Example Message

**Organization created**

You are the manager of this organization.

Riverside Garden Club is ready for members, gardens, and shared progress.

**Continue**

### Dialog Anatomy

#### Success Mark

- Size: 68 × 68 px.
- Background: `#DCEEDB`.
- Action-green check icon.
- Readable forest and deep-green text.

#### Content Hierarchy

- Title: 24 px, bold.
- Role or outcome explanation: 16 px, semibold.
- Supporting context beneath the main message.

#### Forward Action

- 56 px action-green button.
- One clear next step.
- Avoid competing actions in a simple success confirmation.

#### Dialog Surface

- Size: 342 × 342 px.
- Background: white.
- Padding: 24 px.
- Corner radius: 24 px.
- Border: `#DCEEDB`.
- Forest scrim: `#173B2A99`.

---

## 7. Imagery and Iconography

Botanical cues should be gentle and functional. Imagery supports the task rather than competing with it.

### Plant Photos

Upload prompt:

**Add a photo**  
Choose from library or take a photo.

For new plant photography:

- Favor an identifiable crop.
- Use natural daylight.
- Show leaves or growth clearly.
- Keep photos inside rounded content surfaces.
- Keep names, dates, and actions outside the image.

### Line Icons

Reuse the app’s existing line-icon language.

Examples:

- Sprout
- Leaf
- Camera
- Profile
- Reminder
- Date

Usage:

- Green icons sit on pale-green rounded surfaces.
- Subtle icons support inactive navigation and form context.
- Keep icon treatment consistent across screens.

### Identity and Decorative Shapes

- Initials support account identity.
- Ambient circles add warmth.
- Small botanical ornaments should remain decorative, not resemble controls.

---

_Harvest Tracker — Product Style Guide_  
_Original green-and-white palette, based on the restored app screens._
