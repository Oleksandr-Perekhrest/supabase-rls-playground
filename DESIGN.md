---
name: Team Kanban
description: A team Kanban read like airport signage, where every row-level-security decision is posted like a line on a departures board.
world: "airport-signs"
colors:
  sign-bar: "#0B132B"
  sign-sand: "#F4D6B0"
  sign-mist: "#9FB0C8"
  sign-amber: "#D97706"
  sign-amber-text: "#F0A040"
  sign-seam: "#2B3A55"
  ground-dark: "#0B132B"
  surface-dark: "#1C2541"
  column-dark: "#141D38"
  column-head-dark: "#3A506B"
  control-dark: "#7C8FAB"
  ink-card-dark: "#F3ECE2"
  accent-dark: "#D97706"
  live-dark: "#5BC0DE"
  allowed-dark: "#4FD19A"
  rejected-dark: "#FF6B5F"
  guard-dark: "#B8A4F5"
  ground-light: "#F7F5F0"
  surface-light: "#FFFFFF"
  column-light: "#EDEAE3"
  column-head-light: "#CBD5E1"
  ink-light: "#0B132B"
  muted-light: "#475569"
  control-light: "#64748B"
  accent-light: "#B45309"
  live-light: "#0284C7"
  live-text-light: "#0369A1"
  allowed-light: "#047857"
  rejected-light: "#B91C1C"
  guard-light: "#6D28D9"
typography:
  sign-display:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "3rem"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "0.025em"
  sign-heading:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.025em"
  sign-label:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.43
    letterSpacing: "0.05em"
  body:
    fontFamily: "Source Sans 3, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  body-small:
    fontFamily: "Source Sans 3, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  mono:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
rounded:
  none: "0px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.accent-dark}"
    textColor: "{colors.sign-bar}"
    rounded: "{rounded.none}"
    padding: "8px 12px"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.sign-sand}"
    rounded: "{rounded.none}"
    padding: "8px 12px"
  button-danger:
    backgroundColor: "{colors.rejected-dark}"
    textColor: "{colors.sign-bar}"
    rounded: "{rounded.none}"
    padding: "8px 12px"
  field:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.sign-sand}"
    rounded: "{rounded.none}"
    padding: "8px 12px"
  sign-bar:
    backgroundColor: "{colors.sign-bar}"
    textColor: "{colors.sign-sand}"
    height: "64px"
  column:
    backgroundColor: "{colors.column-dark}"
    width: "300px"
  column-head:
    backgroundColor: "{colors.column-head-dark}"
    textColor: "{colors.sign-sand}"
    padding: "4px 8px"
  card:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.ink-card-dark}"
    rounded: "{rounded.none}"
  rail:
    width: "380px"
---

# Design System: Team Kanban

## Overview

**Creative North Star: "The Departures Board"**

The product is a teaching surface for Postgres row-level security, dressed as airport wayfinding: dark signs with clear arrows say who you are (the identity chip, your boarding group), where you are (the Team to Board route trail) and where you may go (every RLS decision posted as a line on a departures board). It refuses the category default of a white SaaS Kanban with soft shadows and one indigo accent.

The dark theme is a navy hall with sand-coloured type and an amber wayfinding accent; cyan marks live things. The light theme is a warm paper hall under the same dark sign bar. Corners are square, rhythm is dense and tabular, and the condensed sign face carries every label, count, time and status word while a humanist sans carries reading.

**Key Characteristics:**
- One dark navy sign bar at the top of every screen, identical in both themes.
- Square corners everywhere; edges are drawn with 1px seams and 4px left rules, not shadows.
- Amber is the only action colour; cyan means live; green, amber-orange, red and violet are reserved for RLS verdicts.
- Barlow Condensed uppercase for signage, Source Sans 3 for reading, monospace only for policy names and SQL.
- Both themes are contrast-tested pair by pair in `web/src/theme/tokens.ts`.

## Colors

A navy-and-sand hall with one amber instruction colour, and a small set of verdict colours that are never decorative. The palette is owner-pinned; entries marked derived were computed to fit the pins and are not owner values.

### Primary
- **Wayfinding Amber** (#D97706 dark, #B45309 light): the accent. Primary buttons, selected switch tracks, drop-target outlines, the 4px left rule on team and board rows. Text on it is navy (#0B132B) in dark, white (#FFFFFF) in light. Amber used as text is #F0A040 in dark and #B45309 in light.

### Secondary
- **Live Cyan** (#5BC0DE dark, #0284C7 light for non-text, #0369A1 light for text): things another "person" is touching right now; the live card outline and the notice rule on the public board.

### Tertiary (RLS verdicts)
- **Allowed Green** (#4FD19A dark, #047857 light): a policy let the action through.
- **Filtered Orange** (#F0A040 dark, #B45309 light): rows silently removed by a policy.
- **Rejected Red** (#FF6B5F dark, #B91C1C light): the action was refused; also the danger button and error banners.
- **Guard Violet** (#B8A4F5 dark, #6D28D9 light): the policy or guard that decided.

### Neutral
- **Sign Bar Navy** (#0B132B, both themes): the sign bar background. Pinned. It also serves as dark ground and as light-theme ink.
- **Sign Sand** (#F4D6B0): sign bar text, and body ink in dark. Pinned. Sign bar muted text is #9FB0C8 and its seam is #2B3A55.
- **Dark Surface** (#1C2541): cards, panels, fields. Pinned. Dark ground is #0B132B.
- **Dark Column** (#141D38): column body, one step below surface. Derived.
- **Slate Header** (#3A506B dark, #CBD5E1 light): column headers and seams. Pinned. Header text is sand in dark and #475569 in light. Dark seam line (#2B3A55) is derived and decorative.
- **Paper Ground** (#F7F5F0) and **White Surface** (#FFFFFF): light theme ground and surface. Pinned.
- **Light Column** (#EDEAE3): light column body, separating columns from the ground without a border. Derived.
- **Slate Secondary** (#475569 light, #9FB0C8 dark): muted text. Light is pinned; dark is derived.
- **Control Slate** (#64748B light, #7C8FAB dark): borders of inputs, selects, switch tracks and secondary buttons (3:1 against surface and ground). Derived.
- **Card Ink** (#F3ECE2 dark, #0B132B light): text on cards. Dark is derived.

### Named Rules
**The Verdict Colour Rule.** Green, orange, red and violet appear only where an RLS decision or guard is being reported. Never use them as decoration or as a second accent.

**The Same Bar Rule.** The sign bar is #0B132B with sand text in both themes; theme tokens never recolour it, and it has its own `signbar-*` variable set.

**The Tinted-Text Rule.** Amber-coloured text stays off the column tint (light accent on light column is 4.18:1); the RLS status block and phone strip sit on the surface instead.

## Typography

**Sign Font:** Barlow Condensed (fallback Arial Narrow, sans-serif), weights 500 to 700.
**Body Font:** Source Sans 3 (fallback system-ui, sans-serif), weights 400 to 700.
**Mono:** the system monospace stack, only for policy names and SQL.

Signage is uppercase and tracked; reading text is sentence case. Both fonts are self-hosted via Fontsource.

### Hierarchy
- **Display** (Barlow Condensed 700, 3rem, uppercase, 0.025em): landing title and Not found only.
- **Headline** (Barlow Condensed 700, 1.875rem, uppercase, 0.025em): every page `h1` and landing section `h2`.
- **Title** (Barlow Condensed 700, 1.25rem, uppercase, 0.025em): the sign bar brand.
- **Label** (Barlow Condensed 600, 0.875rem, uppercase, 0.05em, muted): rail headings, column headers, status words, counts, times (`signLabelClass`).
- **Body** (Source Sans 3 400 to 600, 1rem and 0.875rem): prose, fields, buttons (600), form labels (600, 0.875rem).

## Layout

Application shell: a 64px sign bar (`h-16`) over a content region. The board view is three 300px columns, left-aligned and scrolling horizontally with snap, beside a fixed 380px right rail holding the RLS panel and the activity feed. Below the large breakpoint the rail becomes a 380px-max side sheet opened from the sign bar; below 640px the route trail drops to its own row under the sign bar. Page content uses `max-w-3xl` to `max-w-6xl` containers.

Spacing follows the Tailwind 4px scale, used densely: gaps of 4, 8, 12 and 16px; control padding 8px by 12px; panel padding 16 to 24px. Breakpoints in use: 640px, 768px and 1024px (Tailwind `sm`, `md`, `lg`).

## Elevation & Depth

Flat, with tonal layering: ground, then column, then surface. Edges are drawn, not cast: 1px `line` seams and 4px left rules (accent for navigation rows, live for live notices, rejected for errors and danger zones). Selection and drop targets use a 2px outline (accent for a drop target, live for a live card).

### Named Rules
**The Drawn Edge Rule.** Depth comes from tone and drawn seams. A panel that needs to stand apart gets a seam or a left rule, not a shadow.

## Shapes

Square signage corners: `rounded-none` on buttons, fields, cards, columns, modals and menus. The only round shape is the 20px user avatar image. The switch track and thumb are rectangles. A 32px square amber block carries the "K" brand mark.

## Components

### Buttons
Square, 1px bordered, Source Sans 3 semibold, 8px by 12px padding (`md`, 1rem) or 4px by 8px (`sm`, 0.875rem). Primary is amber fill with navy text (white in light); secondary is transparent with a control-slate border and column tint on hover; danger is rejected-red fill; ghost is borderless. Hover brightens fills by 10% or tints with the column colour. Disabled is 50% opacity with not-allowed cursor. Focus is a 2px outline in the focus colour, offset 2px.

### Fields
Full width, square, 1px control-slate border on surface, 8px by 12px padding, muted placeholder, labels above in semibold 0.875rem.

### Sign bar
Navy, 64px, brand mark and name left, route trail centre, identity chip, RLS and activity trigger, demo switcher, theme toggle and account menu right. Triggers are sign-label type.

### Columns and cards
Columns are 300px of column tint with a slate header (label type, counts as sign text). Cards are surface-coloured with a 4px left rule (line colour by default, live cyan plus a 2px cyan outline when someone else is touching it).

### Rows
Team and board list rows are bordered surface rows with a 4px amber left rule, 16px by 12px padding.

### Banners
Error banners are surface with a rejected-red border, a 4px red left rule and red body text.

### Switch, Menu, Modal
The switch is a 36px by 20px square track (control border; amber fill when on) with a square thumb. Menus and dialogs are square surface panels with a 1px line border; modals dim the page with a 60% black backdrop and can present as a 380px side sheet.

## Do's and Don'ts

### Do:
- **Do** take colour from the CSS variables in `web/src/index.css` (mirrored in `web/src/theme/tokens.ts`); add a token and a contrast pair before introducing a new colour.
- **Do** set every label, count, time, status word and page heading in Barlow Condensed uppercase with tracking (0.025em for headings, 0.05em for labels).
- **Do** use `rounded-none` for every surface and control.
- **Do** express emphasis with a 4px left rule or 1px seam, and keep the sign bar on the `signbar-*` variables.
- **Do** keep monospace to policy names and SQL.
- **Do** keep amber text on surface or ground, never on the column tint.

### Don't:
- **Don't** use green, orange, red or violet outside RLS verdicts and errors.
- **Don't** recolour the sign bar per theme.
- **Don't** reintroduce a white SaaS Kanban look: soft shadows, rounded cards, a single indigo accent.
- **Don't** carry motion beyond finite flips: the `flip-in` (300ms) animation is the board-line settle, and all animation and transitions are disabled under `prefers-reduced-motion`.
