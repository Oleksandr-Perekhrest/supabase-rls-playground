# UI Redesign, Part 1: Visual Foundation and App Shell — Design

Date: 2026-12-16
Status: Awaiting owner approval

This is part 1 of a three-part UI effort, agreed with the owner in this order:

1. **Visual foundation and app shell** (this document).
2. **Live ghosts**: ghosts announce what they are about to do ("Dan is typing a comment…", "Dan is
   moving this card") through Supabase Realtime Broadcast/Presence before the action lands, and the
   ghost tick runs every minute instead of every 3. Separate design.
3. **Polish and audit**: remaining style details the owner will raise, then an audit against the
   Vercel Web Interface Guidelines. Separate design.

## 1. Intent and why

Everything works (Plans 1–5b, live at https://d3kbn70lzqedul.cloudfront.net), but the UI was never
designed. The owner can't comfortably check the app, and the look undermines the portfolio: it
reads as "assembled on a knee". This part gives the working functionality a real wrapper: a visual
system, a navigable shell, and fixes for the interaction problems that block using the app.

Product truth lives in [`PRODUCT.md`](../../../PRODUCT.md) (written in this session with the owner):
two audiences weighted equally (developers/tech leads, and recruiters/hiring managers), WCAG 2.2 AA,
no binding brand.

### Problems reported by the owner (all in scope)

- Landing: four demo buttons wrap 3 + 1; no design at all.
- A demo login lands on a team list, then a team page, then the board. It must go straight to a board.
- Many pages have no way out except editing the URL.
- Drag-and-drop has no preview of the dragged card.
- Modals close neither on Escape nor on a click outside.
- Flat containers, no colour, no style.
- Ghost activity is invisible (the *display* slot is designed here; the live behaviour is part 2).

### Found during review (also in scope)

- The board doesn't scroll horizontally past the activity feed, so the "Done" column is clipped.
- The activity feed is unbounded (40+ entries at full page height).
- The RLS panel always shows a 22-row "Yes" table, pushing "Try forbidden actions" and "Last
  attempt" (the core of the demo) below the fold.

## 2. Goals

- One coherent visual system with **light and dark themes**, built as tokens in Tailwind v4.
- A persistent shell: dark sign bar with wayfinding route (Team → Board), identity chip, one-click
  demo identity switcher, theme toggle, account menu. Every page has a way back.
- Demo login (and identity switch) lands directly on that user's demo board.
- Modals: Escape, backdrop click, focus trap, focus return.
- Drag preview (overlay) while dragging a card.
- Board layout that never clips columns; right rail combining the RLS panel and a bounded activity
  feed; RLS panel led by "Try forbidden actions" and "Last attempt".
- Every existing screen restyled in the new world: landing, login, signup, teams, team, team
  settings, board, card dialog, public board, invite, not found.
- Usable on a phone (390 px wide), designed desktop-first.
- WCAG 2.2 AA throughout, in both themes.

## 3. Non-goals

- Ghost "about to act" signals, Broadcast/Presence, and the faster ghost schedule (part 2). Part 1 ships
  the card's live state (a prop such as `live?: { actor, verb }` rendering the "DAN IS MOVING THIS"
  tag and live outline) and the activity feed's LIVE row type as real components, verified with unit
  tests on fixture data (my call); nothing in the app emits them until part 2 plugs in.
- The Vercel guidelines audit and the owner's further style requests (part 3).
- New product features (labels, due dates, search, notifications).
- Changing RLS policies, the demo guard, or authorization behaviour.
- A custom domain or anything with a cost.

## 4. Anti-goals (a failure even if it "works")

- Any authorization moved into or newly depended on in the frontend. Role-based hiding stays a
  convenience; "Try forbidden actions" must keep sending real requests.
- A UI that hides the RLS story behind the polish: "Last attempt" must stay visible without
  scrolling on a 1440×900 board.
- An airport costume: pictograms, flap animations and signage motifs everywhere. The world lends
  type, palette, density and one signature move, nothing more.
- Regressing tests or accessibility to get a look: all existing suites stay green.
- Stock-looking components inside the committed world (a default-styled select or button is a lapse).

## 5. Constraints

- Stack stays: React 19, Vite, TypeScript, Tailwind CSS v4, TanStack Query, React Router, dnd-kit.
- Free tiers only; no new hosted services.
- All UI text in English.
- E2E tests (44 specs across `web/e2e/`) locate elements mostly by role and accessible name
  (`getByRole('button', { name: 'Log in as Alice (owner)' })`), plus `data-testid="card"`. The
  redesign keeps accessible names and test ids stable unless a flow change requires otherwise;
  flow-dependent tests are updated deliberately (for example `e2e/demo.ts` expects `/teams` after a
  demo login).
- The RLS panel's semantics stay: `aria-label="RLS demo panel"`, `role="status"` with
  `aria-label="Last attempt"`, the "Try forbidden actions" control.
- Demo board ids change at every daily reset, so nothing may hard-code ids.

## 6. Approaches considered

| # | Approach | Trade-offs |
|---|----------|------------|
| **A (chosen)** | Impeccable sets the visual world (tokens in Tailwind v4); **Radix primitives** for complex interactive widgets (dropdown menus, popover), native `<dialog>` for modals, dnd-kit `DragOverlay` for the drag preview | Own identity; accessibility of menus and focus handled by a proven library without imposing a look. One new dependency family (Radix); tokens must be designed. |
| B | shadcn/ui wholesale with a custom theme | Fastest, accessible, but looks like thousands of other shadcn apps: the "no style" problem in nicer clothes; works against using Impeccable. |
| C | Everything hand-rolled, no new dependencies | Zero dependencies, but menus with full keyboard support and focus management must be written and tested by us; lots of work for a principle. |

The owner picked **A**.

## 7. Visual direction: "Airport signs"

Chosen by the owner on Impeccable's decision page (seed reference `seed:f06f9f5f898f9099`, assigned
direction), with the owner's own palette pinned. Reference sketches (first viewport of the board,
1440×900):

- Dark theme: [`assets/2026-12-16-ui-redesign/board-dark.html`](assets/2026-12-16-ui-redesign/board-dark.html)
- Light theme: [`assets/2026-12-16-ui-redesign/board-light.html`](assets/2026-12-16-ui-redesign/board-light.html)
  (dark sign bar and `#0369A1` live text, as decided below)

These are committed copies; Impeccable's own `.impeccable/mocks/` is local runtime state and is not
committed.

**Thesis.** Finding your way in an airport: dark signs with clear arrows tell you who you are, where
you are and where you may go. The app's mechanism, the same database answering differently to
different identities, maps onto wayfinding: identity is your boarding group, the route is
Team → Board, and every RLS decision is posted like a line on a departures board. It refuses the
category default (white SaaS Kanban with soft shadows and one indigo accent).

**What the world lends (and only this):** condensed signage type for wayfinding and status, the
palette, a dense, tabular rhythm, and one signature move. Layout, navigation and controls stay
standard web patterns.

### 7.1 Palette (owner-pinned)

| Role | Dark theme | Light theme |
|---|---|---|
| App ground | `#0B132B` | `#F7F5F0` |
| Sign bar (header) | `#0B132B` (+ 1px `#2B3A55` bottom seam) | `#0B132B` in both themes (owner's decision): the sign over a light hall |
| Surfaces: cards, rail, dialogs | `#1C2541` | `#FFFFFF` |
| Column ground | between ground and surface (sketch: `#141D38`) | warm tint (sketch: `#EDEAE3`) |
| Column header tab, borders | `#3A506B` (text `#F4D6B0`) | `#CBD5E1` (text `#475569`) |
| Primary text | `#F4D6B0` / near-white `#F3ECE2` on cards | `#0B132B` |
| Secondary text | tint `#9FB0C8` | `#475569` |
| Wayfinding accent: route arrow, identity chip, counts, primary actions | `#D97706` (`#F0A040` for small text on dark) | `#B45309` |
| Live: ghost activity, LIVE rows, policy names, links | `#5BC0DE` | `#0284C7` for non-text (live card outline, fills, focus accents); **`#0369A1` for text** (links, policy names, LIVE), owner's decision: `#0284C7` is only 4.1:1 on white and 3.76:1 on `#F7F5F0` |

**RLS outcome colours** are the only colours outside the palette, used only for RLS results and
denied activity rows, never as decoration (raise from the orienteering challenger):

| Outcome | Dark | Light |
|---|---|---|
| Allowed / done | `#4FD19A` | `#047857` |
| Filtered (0 rows) | amber, as wayfinding (`#F0A040`) | `#B45309` |
| Rejected (42501) / denied | `#FF6B5F` | `#B91C1C` |
| Guard (not RLS, demo guard or trigger) | builder's call within the palette, distinct from rejected | same |

Every text/background pair must meet AA (4.5:1 body, 3:1 large text and UI boundaries) in both
themes. **Pinned values** are the owner's six dark hues (`#0B132B`, `#1C2541`, `#3A506B`, `#5BC0DE`,
`#F4D6B0`, `#D97706`) and the owner's light mapping (`#F7F5F0`, `#FFFFFF`, `#CBD5E1`, `#475569`,
`#0B132B`, `#B45309`, `#0284C7`/`#0369A1`). Measured: `#B45309` 4.61:1 on `#F7F5F0`, `#475569` on
`#CBD5E1` 5.1:1, `#5BC0DE` 7.2–8.8:1 on the dark surfaces. If a pinned value fails in a new pairing,
the builder keeps the value for non-text use and picks a darker/lighter text variant of the same hue
(as with `#0369A1`), and lists it in the final report; derived tints may be nudged freely.

In the light theme, the sign bar keeps its dark-theme text colours (sand text, `#F0A040` arrow and
chip), since it stays dark navy.

### 7.2 Type

- **Signage voice**: a condensed grotesk (sketch: Barlow Condensed 500–700) for the route, column
  headers, status words (FILTERED · 0 ROWS), counts and timestamps, uppercase with tracking where it
  is a label.
- **Reading voice**: a humanist sans (sketch: Source Sans 3 400–700) for card titles, body, forms.
- Tabular numerals for counts and times. A monospace only for policy names and SQL (`using`/`with
  check`) in the RLS panel.
- Fonts are self-hosted (my call: `@fontsource` packages, no request to Google at runtime).
- Hierarchy by scale contrast (large route and status, small tabular metadata), not by nested boxes
  (raise from the type-specimen challenger).

### 7.3 Signature move

**The departures line.** The RLS panel's "Last attempt" is set like the top line of a departures
board: a large condensed status (ALLOWED / FILTERED · 0 ROWS / REJECTED · 42501 / BLOCKED BY GUARD),
the action below it ("DELETE CARD "CREATE BRAND ASSETS""), then the plain-language explanation and
the likely policy. When a new attempt arrives, the status characters flip in (a short split-flap
style transition, under 400 ms); with `prefers-reduced-motion` it changes instantly. The activity
feed underneath uses the same departures grammar: time column, event, status word (DONE / DENIED /
LIVE). This is the only place the flap motion appears.

### 7.4 Raises carried from the declined challengers

- Destructive actions stand apart with deliberate empty space; shell panels persist and navigation
  changes only their contents (developer-console challenger).
- One reserved signal set for RLS outcomes only (orienteering challenger).
- Each fact said once: the capability table collapses to what this role **cannot** do (record-sleeve
  challenger).
- Strict module grid: columns are whole fixed-width modules; the board scrolls by module (grid-poster
  challenger).
- The next identity is always one click away in the sign bar (vertical-feed challenger).
- Hierarchy by scale contrast (type-specimen challenger).

## 8. Screens and behaviour

### 8.1 Shell (all signed-in pages)

- **Sign bar** (dark navy in both themes, ~64 px): product mark + name (links to `/teams` for
  regular users, to the current demo board for demo users); the **route** "Team → Board" where each
  segment is a link (team segment → team page); on the right, the **identity chip** (initial block in
  accent + name + role in the current team, e.g. "Bob · MEMBER"), then:
  - for demo users, a **Switch** menu listing the other three demo users ("Alice (owner)",
    "Victor (viewer)", "Eve (outsider)"); choosing one runs the same demo login and lands on that
    user's demo board (§8.3);
  - the **theme toggle** (light/dark; default follows `prefers-color-scheme`; choice saved in
    `localStorage`);
  - the **account menu** (Radix dropdown): Edit display name, Show/Hide RLS panel (regular users), Log
    out. Existing accessible names stay ("Account…" button, menu items).
- **Right rail** (380 px on desktop, persistent): for demo users, or when a regular user pins it,
  the RLS panel (§8.6) on top; on board pages, the activity feed (§8.7) below it. Regular users
  without the panel pinned see only the activity feed on board pages and no rail elsewhere.
- Every page reachable in the app has a link back up its route; no dead ends.

### 8.2 Landing (`/`)

- First screen legible to a recruiter: what this is in one sentence, and the four demo identities as
  four equal **gate tiles** in one row on desktop (2×2 on narrow screens): name, role, one line on
  what that role can do, and the accessible name kept as "Log in as Alice (owner)" etc.
- Secondary actions: "View a public demo board" (logged out, read-only), Sign up, Log in, View the
  code on GitHub; "Open my teams" when signed in.
- A short "what you'll see" strip for developers (RLS rejects or filters real requests; ghosts work
  the board; daily reset), each linking to depth (README sections) where relevant.
- Uses the same world: dark sign bar, wayfinding accent. Composition is the builder's call within the
  direction; no invented claims or metrics.

### 8.3 Demo login lands on a board

- Alice, Bob and Victor land on "Product Launch" (Acme Demo Team); Eve lands on "Ideas" (her team
  "Eve's Side Project").
- The landing board is resolved at runtime, never hard-coded (ids change at every reset). My call: a
  small SQL function (for example `public.demo_home_board_id()`, `security invoker`, so RLS applies)
  returning the caller's demo home board; falls back to `/teams` if it returns null. The builder may
  choose an equivalent client-side query if it is as robust; whichever is chosen gets a test.
- `e2e/demo.ts` and any test relying on the `/teams` redirect are updated to the new destination.

### 8.4 Board page

- Columns are fixed-width modules (sketch: 300 px, 20 px gap) on the column ground, with a header tab
  (signage voice, uppercase) and a count badge in the accent. The board area scrolls horizontally
  inside its own region, so no column is ever clipped by the rail; scroll snaps to column modules on
  touch.
- Cards: surface colour, 1px border, a 4px left edge (colour reserved for state: default neutral; live
  state uses the live colour in part 2), title in the reading voice, a metadata row (comment count,
  attachment count when cheap to show, assignee avatar).
- **Drag preview**: dnd-kit `DragOverlay` renders a lifted copy of the card under the pointer while
  the original slot shows a placeholder outline; drop targets highlight. Keyboard moving keeps working
  (KeyboardSensor) with visible focus.
- Board actions ("…" menu: rename, make public/private, delete) move into a Radix dropdown; "Delete
  board" is separated from the others by space and a divider (raise). Accessible names stay.
- When the board is public, the existing read-only input labelled "Public link" stays in the board
  header (e2e reads it with `getByLabel('Public link')`), restyled, with a new "Copy" button next to
  it (my call).
- Column actions ("…": rename, delete) likewise.
- "Add card" and "Add column" keep their names and inline forms, restyled.
- Empty, loading and error states are designed (not bare text).

### 8.5 Card dialog and all modals

- Native `<dialog>` opened with `showModal()`: Escape closes (native `cancel` event), clicking the
  backdrop closes, focus is trapped inside and returns to the card that opened it.
- Closing with unsaved edits: my call, close without a prompt (current behaviour; edits are cheap to
  redo). The builder must not add a confirm step.
- Layout: title and description as the main column; assignee, column, attachments and comments
  restyled; "Delete card" separated by space from Save/Close (raise). Accessible names stay ("Save",
  "Delete card", "Close", "Comment", …).
- The same modal component is used for every confirmation (my call): Delete board, Delete column,
  Confirm delete team (today inline `role="dialog"` blocks) and the Delete card confirm inside the
  card dialog become modals on the shared component, with Escape, focus trap and focus return. A
  confirm opened from the card dialog stacks on top of it and returns focus into it. "Create team"
  stays an inline form (it isn't a confirmation). Accessible names of the buttons stay.

### 8.6 RLS panel

Order, top to bottom:

1. **Try forbidden actions**: a switch (still a labelled checkbox semantically, accessible name
   unchanged), with the one-line explanation.
2. **Last attempt**: the departures line (§7.3). Shows the policy name, its comment, and
   `using`/`with check` SQL in a collapsible block (collapsed by default). Before any attempt, an
   empty state telling the visitor what to try (for example "Turn on Try forbidden actions and delete
   someone else's card").
3. **As Bob (member) you cannot**: a few grouped, hand-written phrases per role, as in the sketch
   (my call), for example member: "delete others' cards · delete columns · make boards public ·
   manage the team"; viewer: "change anything on the board · comment · upload files"; outsider: one
   line, "You're not in this team: you see only its public boards." Owner on the demo team: what the
   demo guard locks. The phrases come from a mapping of groups to capability actions, unit-tested
   against `capabilityRows` so a phrase never claims something the rows contradict. A "Show all
   permissions" disclosure expands the full table.
4. Identity line ("Signed in as Bob · member of Acme Demo Team") moves into the sign bar's identity
   chip; the panel doesn't repeat it (each fact once).

At 1440×900 on the board, items 1–2 are fully visible without scrolling.

### 8.7 Activity feed

- Lives in the rail under the RLS panel on board pages.
- Departures grammar: time column (tabular, "NOW" for under a minute, then HH:MM local time for
  today, then a date), event text, status word: DONE for successful actions, DENIED for
  `*.denied` entries (ghost Olena's attempts), LIVE reserved for part 2.
- DENIED is any entry with `succeeded = false` (`activity_log.succeeded`), which is how denied
  attempts are recorded today.
- Bounded: shows the latest entries that fit (around 8–10) with a "Show more" control that expands in
  place (no new route). The existing query and RLS filtering stay.

### 8.8 Other pages

- **Teams** (`/teams`), **Team** (`/teams/:id`), **Team settings**: restyled lists and forms in the
  world; route segments in the sign bar; the team page lists boards as tiles with a visibility marker
  (private/public).
- **Login, Sign up, Invite**: centred single-column forms under the sign bar (no route segments),
  with links back to the landing page.
- **Public board** (`/public/boards/:id`): the same board styling, read-only, with a slim banner "You
  are viewing a public board, logged out. RLS for the anon role lets you read only." and a link back to
  the landing page.
- **Not found**: a proper page with a way back.

### 8.9 Responsive

- Desktop-first, designed at 1440×900, verified at 1280 and 390 px wide.
- Below ~1024 px (this includes two tabs side by side on a 1440 screen, a common demo move), the
  rail becomes a drawer opened from an "RLS" button in the sign bar, **and** a slim sticky strip
  under the sign bar shows the departures line in one row (status word, action, likely policy),
  owner's decision, so the signature move stays visible. Clicking the strip opens the drawer. For
  regular users without the panel, the activity feed goes into the same drawer.
- Below ~640 px: route collapses to the current segment with a back arrow; landing gate tiles go 2×2
  then 1 column; the board scrolls horizontally with column snap.

### 8.10 Motion

- Only purposeful motion: the departures flip (§7.3), dialog open/close, drag lift/drop, drawer slide.
- All motion respects `prefers-reduced-motion` (instant changes).

## 9. Testing and verification

- All existing suites stay green: unit (vitest), integration, e2e (Playwright), pgTAP, plus lint and
  typecheck.
- New or changed e2e coverage at least for: demo login lands on the right board (all four users);
  identity switch from the sign bar; Escape and backdrop close the card dialog and focus returns;
  drag shows an overlay and still moves the card; theme toggle persists; every page has a working way
  back to its parent; the RLS panel's Last attempt is visible without scrolling at 1440×900.
- If the demo home board is a SQL function, a pgTAP test per demo user and for a non-demo user.
- Accessibility: automated axe checks (my call: `@axe-core/playwright` in the e2e suite) on the main
  pages in both themes, plus keyboard walk-throughs of the shell, menus, dialog and board.
- Impeccable's own finish: the direction contract recorded in the surface brief before building,
  captures at desktop and mobile, the detector, the `impeccable-finish-reviewer` verdict against the
  chosen sketches, and `DESIGN.md` written by the documenter from the shipped build.

## 10. Left to the builder

- Exact tints between the pinned hues, spacing scale, radii (the sketches use square signage corners;
  keep that character), shadow/elevation steps, and the exact type scale.
- Landing composition within §8.2.
- Component structure, file layout, and how tokens are expressed in Tailwind v4 (`@theme`, CSS
  variables for the two themes).
- Which Radix packages exactly (menus and popover at minimum), and whether any other widget needs one.
- Whether the demo home board comes from a SQL function or a client query (§8.3), with a test either
  way. Note: `startDemoSession` currently reloads to `/teams` through a handoff before the session
  exists (`web/src/demo/session.ts`); the redirect to the home board must happen after the handoff.
- Guard outcome colour (§7.1) within the palette.
