# Plan 6: UI Redesign Part 1 (Visual Foundation and App Shell) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the working app a designed "Airport signs" look in light and dark themes, a navigable shell with one-click identity switching, demo logins that land on a board, accessible modals and menus, a drag preview, and a redesigned RLS panel and activity feed.

**Architecture:** Colours, fonts and themes live as CSS variables mapped into Tailwind v4 `@theme`, with `src/theme/tokens.ts` as the tested source of truth. Small UI primitives (`src/ui/`) wrap a native `<dialog>` and Radix DropdownMenu. A new shell (`src/shell/`) replaces the old header and hosts the right rail (RLS panel + activity). Pages keep their data hooks and accessible names and only change markup.

**Tech Stack:** React 19, Vite 8, TypeScript 7, Tailwind CSS v4, TanStack Query 5, React Router 8, dnd-kit, `@radix-ui/react-dropdown-menu` (new), `@fontsource/barlow-condensed` and `@fontsource/source-sans-3` (new), `@axe-core/playwright` (new, dev), Vitest, Playwright, pgTAP.

**Spec:** [`docs/superpowers/specs/2026-12-16-ui-redesign-shell-design.md`](../specs/2026-12-16-ui-redesign-shell-design.md). Reference sketches: [`board-dark.html`](../specs/assets/2026-12-16-ui-redesign/board-dark.html), [`board-light.html`](../specs/assets/2026-12-16-ui-redesign/board-light.html). Product context: [`PRODUCT.md`](../../../PRODUCT.md).

## Global Constraints

- All UI text, code, comments and commits in English.
- Free tiers only; no new hosted services. No `service_role` anywhere in `web/src` (CI greps for it).
- Authorization stays in Postgres. Role-based hiding stays a convenience. "Try forbidden actions" keeps sending real requests.
- **Keep these accessible names and selectors working** (e2e depends on them): `Log in as Alice (owner)` / `Bob (member)` / `Victor (viewer)` / `Eve (outsider)`; heading `Team Kanban` and the text `A team Kanban board that demonstrates Supabase Row Level Security.` on `/`; button whose name starts with `Account` (and contains `Account: <display name>`), menu items `Edit display name`, `Show RLS panel`, `Hide RLS panel`, `Log out`; `Board menu`, `Column menu` buttons with menu items `Rename board`, `Make board public`/`Make board private`, `Delete board`, `Rename column`, `Delete column`; dialogs named `Delete board`, `Delete column`, `Confirm delete team`, and the card dialog named by the card title; buttons `Save`, `Cancel`, `Close`, `Delete card`, `Confirm delete`, `Comment`, `Add card`, `Add column`, `Add`, `Create`, `Create team`, `New board`, `Leave team`, `Delete team`, `Rename team`; labels `Card title`, `Column name`, `Board name`, `Team name`, `Display name`, `Title`, `Description`, `Add a comment`, `Public link`, `Try forbidden actions`; regions named by column name, `Comments`, `Attachments`; `aside` named `RLS demo panel`; `role="status"` named `Last attempt`; `complementary` named `Activity` (absent on the public board for logged-out visitors); `data-testid="card"` on each card button (and on nothing else); a card button's inner text is the title plus the assignee name only when assigned. Also kept: headings `Your teams`, `Members`, `Team settings: <name>`, `Log in`; texts `Board not found, or you do not have access.`, `This board is not public, or it does not exist.`, `GitHub login is not configured here`, `Public board — read-only view. Anyone with this link can see it.`; labels `Email`, `Password`, `Invite role`, `Invite link`, `Role for <name>`, `Assignee`, `Column`, `Attach file`, `Edit comment`; buttons `Create account`, `Continue with GitHub`, `Create invite`, `Revoke`, `Join team`, `Save comment`, `Edit`, `Delete`; link `Settings`. Product marks (landing and sign bar) are not headings: `/` has exactly one heading named `Team Kanban`. Pages keep rendering their own `<main>`; layouts never add a second one.
- **The Last attempt status keeps the existing texts** from `OUTCOME_TEXT` and `GUARDS[*].title` in `web/src/demo/explain.ts` (e2e matches them); the new departures headline is added above them.
- Palette, pinned by the owner (spec §7.1). Dark: ground `#0B132B`, surface `#1C2541`, column header/borders `#3A506B` (header text `#F4D6B0`), text `#F4D6B0` / `#F3ECE2` on cards, muted `#9FB0C8`, accent `#D97706` (small text on dark `#F0A040`), live `#5BC0DE`, allowed `#4FD19A`, rejected `#FF6B5F`. Light: ground `#F7F5F0`, surface `#FFFFFF`, column header/borders `#CBD5E1` (header text `#475569`), text `#0B132B`, muted `#475569`, accent `#B45309`, live non-text `#0284C7`, live text `#0369A1`, allowed `#047857`, rejected `#B91C1C`. Sign bar `#0B132B` in both themes, with dark-theme text colours. Filtered uses the accent.
- WCAG 2.2 AA in both themes: 4.5:1 body text, 3:1 large text and UI boundaries; `prefers-reduced-motion` disables all motion.
- Square signage corners (no large radii); condensed signage voice (Barlow Condensed 500–700) for route, column headers, status words, counts, times; reading voice (Source Sans 3 400–700) for everything else; system monospace only for policy names and SQL.
- Demo board ids change at every reset: never hard-code ids.
- Unit-tested modules (`theme.ts`, `tokens.ts`, `gates.ts`, `cannot.ts`, `headline.ts`, `departures.ts`, `CardFace.tsx`, `DepartureRow.tsx`) must not import `lib/supabase.ts` or `demo/session.ts` (directly or transitively) and must not touch `window`/`document` at module scope: Vitest runs in the node environment.
- Node ≥ 24. Run web commands from `web/`. E2E and integration need the local stack (`supabase start`, `../scripts/functions-env.sh`, `../scripts/local-env.sh`), as in CI.

## Review Focus

- **Demo world reset while a tab is open / non-demo user at `/demo`**: `/demo` must fall back to `/teams`, never spin or crash. Test in Task 4 (e2e: a regular user visiting `/demo` lands on `/teams`; pgTAP: function returns null for a non-demo user).
- **Escape inside a stacked confirm**: Escape in the Delete card confirm closes only the confirm and leaves the card dialog open with focus inside it. Test in Task 8.
- **Theme resolution order**: stored choice beats system preference; no stored choice follows `prefers-color-scheme`; an invalid stored value is ignored. Test in Task 1 (unit) and Task 3 (e2e persistence across reload).
- **Long names**: a 120-character card title or an 80-character board name (the `boards.name` check limit) must not widen a column or push the sign bar's identity chip off-screen (truncate with the full text in `title`). Test in Task 7 (card) and Task 3 (board name in route).
- **Keyboard focus visibility** on the dark ground and on the dark sign bar in the light theme: a focused card and a focused sign-bar control show a visible outline. Test in Task 12 (e2e computed `outline-style` not `none`).

---

### Task 1: Theme foundation (tokens, fonts, themes, test harness, direction contract)

**Files:**
- Modify: `web/package.json`, `web/package-lock.json` (add `@fontsource/barlow-condensed`, `@fontsource/source-sans-3`)
- Create: `web/src/theme/tokens.ts`, `web/src/theme/contrast.ts`, `web/src/theme/theme.ts`
- Modify: `web/src/index.css`, `web/index.html`, `web/src/main.tsx`
- Test: `web/src/theme/tokens.test.ts`, `web/src/theme/theme.test.ts`
- Create (Impeccable state, committed): the surface brief written by `impeccable surface-brief write`

**Interfaces:**
- Produces:
  - `type ThemeName = 'light' | 'dark'`
  - `TOKENS: Record<ThemeName, Record<TokenName, string>>` where `TokenName` is `'ground' | 'signbar' | 'surface' | 'column' | 'columnHead' | 'columnHeadText' | 'line' | 'control' | 'ink' | 'inkCard' | 'muted' | 'accent' | 'accentText' | 'onAccent' | 'live' | 'liveText' | 'allowed' | 'filtered' | 'rejected' | 'onRejected' | 'guard' | 'focus'`. `line` is decorative (pinned `#3A506B` dark / `#CBD5E1` light, not contrast-tested); `control` is the border of anything that identifies a control (inputs, selects, switch track, secondary buttons) and must reach 3:1; `onRejected` is text on a `rejected` fill.
  - `SIGNBAR: { bg, ink, muted, accent, accentText, line }` (same in both themes)
  - `CONTRAST_PAIRS: { theme: ThemeName | 'signbar'; fg: TokenName | keyof typeof SIGNBAR; bg: ...; min: 4.5 | 3 }[]`
  - `contrastRatio(a: string, b: string): number` (WCAG relative luminance formula)
  - `THEME_KEY = 'theme'` (localStorage), `resolveTheme(stored: string | null, prefersDark: boolean): ThemeName`, `useTheme(): [ThemeName, (t: ThemeName) => void]` (writes localStorage and `document.documentElement.dataset.theme`)
  - Tailwind utilities from `@theme`: colours `ground signbar surface column column-head column-head-ink line control ink ink-card muted accent accent-ink on-accent live live-ink allowed filtered rejected on-rejected guard focus` (as `bg-*`, `text-*`, `border-*`, `outline-*`), plus `signbar-ink signbar-muted signbar-accent signbar-accent-ink signbar-line`; fonts `font-sign`, `font-body`, `font-mono`.

- [ ] **Step 1: Record the direction contract (Impeccable, before any UI code)**

From the repo root, write a body file with the six blocks from Impeccable's new-work §5, then run
`"$IMPECCABLE/scripts/impeccable" surface-brief write web/src <body-file>` and read it back with
`surface-brief read web/src` (`$IMPECCABLE` = `~/.claude/plugins/cache/impeccable/impeccable/4.13.16/skills/impeccable`).
Content: THESIS = spec §7 thesis; OWN-WORLD = palette + type of §7.1–7.2; STORY = PRODUCT.md
"Success" sentence; FIRST VIEWPORT = the board at 1440×900 as in `board-dark.html`; FORM =
`assigned direction, position 5 of 7, seed:f06f9f5f898f9099`; FINISH = the verbatim sentence
`"unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"`.
Also record mode `operate` and the owner-pinned palette. Never copy any of it into `web/src` code or the bundle.

- [ ] **Step 2: Write the failing tests**

`tokens.test.ts`:
- `it('every listed pair meets its contrast minimum')`: for each `CONTRAST_PAIRS` entry, `contrastRatio(fg, bg) >= min`.
- `it('pins the owner palette')`: `TOKENS.dark.ground === '#0B132B'`, `TOKENS.dark.surface === '#1C2541'`, `TOKENS.dark.accent === '#D97706'`, `TOKENS.dark.live === '#5BC0DE'`, `TOKENS.light.ground === '#F7F5F0'`, `TOKENS.light.accent === '#B45309'`, `TOKENS.light.live === '#0284C7'`, `TOKENS.light.liveText === '#0369A1'`, `SIGNBAR.bg === '#0B132B'`.
- `it('index.css defines the same values')`: import it with `import css from '../index.css?raw'` (typed by `vite/client`; `node:fs` fails typecheck because the app tsconfig has no Node types), parse the `[data-theme='dark']` and `[data-theme='light']` blocks (`--<kebab-token>: #xxxxxx;`), and assert every `TOKENS` entry appears with the same value (case-insensitive).
- `it('contrastRatio matches known values')`: `contrastRatio('#000000', '#FFFFFF') ≈ 21`, `contrastRatio('#0284C7', '#FFFFFF')` rounds to `4.1`.

`CONTRAST_PAIRS` must include at least: ink/ground, ink/surface, inkCard/surface, muted/surface, muted/ground, columnHeadText/columnHead, accentText/ground, accentText/surface, liveText/surface, liveText/ground, allowed/surface, filtered/surface, rejected/surface, guard/surface, onAccent/accent, onRejected/rejected, accentText/column, muted/column, ink/column (all 4.5), control/surface, control/ground, live/surface, focus/ground, focus/surface, focus/column (3), for both themes, plus signbar ink/accentText/muted on signbar bg (4.5) and focus on signbar bg (3). Count badges and other small accent labels on `columnHead` are accent **fills** with `onAccent` text (accent text on the header tab fails: 3.38 light, 3.86 dark). Note light `accentText` on `column` `#EDEAE3` is 4.18: lighten the column tint (or darken nothing pinned) until it passes.

`theme.test.ts`:
- `resolveTheme('dark', false) === 'dark'`, `resolveTheme('light', true) === 'light'`, `resolveTheme(null, true) === 'dark'`, `resolveTheme(null, false) === 'light'`, `resolveTheme('purple', true) === 'dark'`.

- [ ] **Step 3: Run them to see them fail**

Run: `npm run test:unit -- src/theme`
Expected: FAIL (modules not found).

- [ ] **Step 4: Implement**

- Add `.impeccable/decision-payload.json` to the root `.gitignore` (Impeccable's `mocks/`, `questions/`, `review/` already ignore themselves).
- Install fonts: `npm i @fontsource/barlow-condensed @fontsource/source-sans-3`; import weights 500/600/700 and 400/600/700 in `main.tsx`.
- `tokens.ts` with the values from Global Constraints. Tints the spec leaves open (sketch values): dark `column #141D38`, `line #2B3A55`, `guard` and `focus` your choice within the palette; light `column` a warm tint lighter than `#EDEAE3` so accent text passes, `line #CBD5E1`; `control` dark and light are new tints in the slate family that reach 3:1 (pinned `#3A506B` is only 1.83:1 on `#1C2541`, `#CBD5E1` 1.48:1 on white). `onAccent` is the text colour on accent fills (dark `#0B132B`, light `#FFFFFF`). Adjust any non-pinned tint until every pair passes.
- `index.css`: `@import "tailwindcss";`, then the two `[data-theme=…]` blocks of CSS variables, `@theme inline { --color-ground: var(--ground); … --font-sign: 'Barlow Condensed', …; --font-body: 'Source Sans 3', …; --font-mono: ui-monospace, … }`, base styles (`body` uses `bg-ground text-ink font-body`), a global `:focus-visible` outline using `--focus`, and `@media (prefers-reduced-motion: reduce) { *, ::before, ::after { animation: none !important; transition: none !important; } }`.
- `index.html`: an inline `<script>` in `<head>` that sets `document.documentElement.dataset.theme` from `localStorage.theme` or `matchMedia('(prefers-color-scheme: dark)')`, so there is no flash before React loads. Keep the logic identical to `resolveTheme`.
- `theme.ts`: `useTheme` via `useSyncExternalStore` (same pattern as `src/demo/prefs.ts`).

- [ ] **Step 5: Run tests, lint, typecheck, build**

Run: `npm run test:unit && npm run lint && npm run typecheck && npm run build`
Expected: all PASS.

- [ ] **Step 6: Commit**

```bash
git add .gitignore web/package.json web/package-lock.json web/src/theme web/src/index.css web/index.html web/src/main.tsx .impeccable/surfaces
git commit -m "feat(web): theme tokens, fonts and light/dark themes"
```
(Use the path `surface-brief write` actually created if it is not `.impeccable/surfaces`.)

---

### Task 2: UI primitives (buttons, fields, modal, confirm, menu, switch)

**Files:**
- Modify: `web/package.json`, `web/package-lock.json` (add `@radix-ui/react-dropdown-menu`)
- Create: `web/src/ui/styles.ts`, `web/src/ui/Modal.tsx`, `web/src/ui/ConfirmDialog.tsx`, `web/src/ui/Menu.tsx`, `web/src/ui/Switch.tsx`
- Test: `web/src/ui/styles.test.ts` (behaviour is covered by e2e in Tasks 3, 7 and 8)

**Interfaces:**
- Consumes: Task 1 Tailwind utilities.
- Produces:
  - `buttonClass(variant: 'primary' | 'secondary' | 'danger' | 'ghost', size?: 'sm' | 'md'): string`, `fieldClass: string`, `labelClass: string`, `signLabelClass: string` (condensed uppercase label)
  - `Modal(props: { label: string; open: boolean; onClose: () => void; children: ReactNode; variant?: 'center' | 'sheet'; className?: string }): JSX.Element` — native `<dialog aria-label={label}>`, `showModal()` when `open` turns true, `close()` when false; `cancel` event → `onClose()` (prevent default so React state stays the source of truth); a click whose target is the `<dialog>` element itself (the backdrop area) → `onClose()`; on close, focus returns to `document.activeElement` captured at open. Implementation rules (required for stacked dialogs and the e2e): open with `if (!el.open) el.showModal()` (StrictMode double effects); every `cancel`/`close`/`click` handler returns early when `e.target !== e.currentTarget`, because React 19 propagates these events through the React tree and a nested `ConfirmDialog` would otherwise also close its parent; also listen for `close` and call `onClose()` if the browser closed it natively (Chrome may make `cancel` non-cancelable); because callers close by **unmounting**, `close()` and the focus restore run in the effect cleanup as well as when `open` turns false. `variant="sheet"` docks to the right edge, full height, 380 px max width. Open/close motion: fade plus a short slide (≤ 200 ms), none under reduced motion.
  - `ConfirmDialog(props: { label: string; message: ReactNode; confirmLabel: string; onConfirm: () => void; onCancel: () => void; pending?: boolean; error?: unknown }): JSX.Element` — a `Modal` (always open while mounted) with the message, `<ErrorBanner>`, a danger button `confirmLabel` and a secondary `Cancel`, with the danger button separated by space (spec §7.4). Initial focus on `Cancel`.
  - `Menu(props: { label?: string; trigger?: ReactNode; children: ReactNode; align?: 'start' | 'end'; portal?: boolean })` — Radix `DropdownMenu.Root modal={false}` (no `hideOthers`/`aria-hidden` on `#root`) with `Trigger`, optional `Portal` (default `true`; `portal={false}` renders the content inside the trigger's parent so `region.getByRole('menuitem')` finds it) and `Content`. The trigger button gets `aria-label={label}` only when `label` is given; menus with a text trigger (Account) pass no label so the accessible name stays the visible text. Default trigger content `…`.
  - `MenuItem` items that open a `Modal` call `e.preventDefault()` in the content's `onCloseAutoFocus` (exposed as `Menu` prop `restoreFocus?: boolean`, default `true`) so Radix doesn't steal focus from the new dialog.
  - `MenuItem(props: { onSelect: () => void; danger?: boolean; children: ReactNode })`, `MenuSeparator()`.
  - `Switch(props: { label: string; checked: boolean; onChange: (on: boolean) => void; description?: string })` — an `<input type="checkbox" role="switch">` inside a `<label>` containing only the label text, so `getByLabel(label).check()` keeps working; the description sits outside the label and is linked with `aria-describedby`; track border `control`, checked fill accent.
  - Danger buttons use a `rejected` fill with `onRejected` text.

- [ ] **Step 1: Write the failing tests**

- `styles.test.ts`: `buttonClass('primary')` contains `bg-accent` and `text-on-accent`; `buttonClass('danger')` contains `text-rejected` or `bg-rejected`; `buttonClass('ghost', 'sm')` differs from `buttonClass('ghost', 'md')`.
- Modal/Menu behaviour is covered by e2e in Tasks 7 and 8 (jsdom has no `showModal`; the project has no component test library and this plan adds none).

- [ ] **Step 2: Run to see it fail**

Run: `npm run test:unit -- src/ui`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement the primitives** per the Interfaces block. `npm i @radix-ui/react-dropdown-menu`. Menu content uses surface colour, 1px `line` border, square corners, items in the reading voice; danger items in `rejected`.

- [ ] **Step 4: Run tests, lint, typecheck**

Run: `npm run test:unit && npm run lint && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/package.json web/package-lock.json web/src/ui
git commit -m "feat(web): UI primitives (modal, confirm, menu, switch, button and field styles)"
```

---

### Task 3: App shell (sign bar, route trail, identity, switcher, theme toggle, account menu, rail, not found)

**Files:**
- Create: `web/src/shell/SignBar.tsx`, `web/src/shell/RouteTrail.tsx`, `web/src/shell/useCurrentRoute.ts`, `web/src/shell/IdentityChip.tsx`, `web/src/shell/DemoSwitcher.tsx`, `web/src/shell/ThemeToggle.tsx`, `web/src/shell/AccountMenu.tsx`, `web/src/shell/Rail.tsx`, `web/src/shell/NotFoundPage.tsx`
- Modify: `web/src/auth/AppLayout.tsx`, `web/src/App.tsx` (not-found route), `web/src/demo/useCurrentTeamId.ts` (reuse `useCurrentRoute`), `web/src/boards/BoardPage.tsx` (remove its `ActivityFeed`; the rail renders it)
- Delete: `web/src/auth/ProfileMenu.tsx` (replaced by `AccountMenu`)
- Test: `web/e2e/shell.spec.ts`

**Interfaces:**
- Consumes: Task 1 `useTheme`; Task 2 `Menu`, `MenuItem`, `MenuSeparator`, `Modal`, `buttonClass`, `fieldClass`; existing `useBoard`, `useTeam`, `useMyRole`, `useProfile`, `usePanelPinned`, `isDemoUser`, `startDemoSession`, `DEMO_USERS`.
- Produces:
  - `useCurrentRoute(): { teamId: string | null; boardId: string | null }` (from the pathname like today's `useCurrentTeamId`; `teamId` falls back to the board's `team_id`). `useCurrentTeamId()` keeps its signature and delegates.
  - `SignBar()`: dark `bg-signbar` bar, ~64 px: product mark + "Team Kanban" (link to `/teams`; Task 4 changes it to `/demo` for demo users), `RouteTrail`, then on the right `IdentityChip`, `DemoSwitcher` (demo users only), `ThemeToggle`, `AccountMenu`.
  - `RouteTrail()`: `<nav aria-label="Breadcrumb">` with the team name as a link to `/teams/:id` and, on board pages, an accent arrow and the board name with `aria-current="page"` (text, not a link). On a team or team-settings page the team name is the current segment (`aria-current="page"`, not a link) and on settings a link back to the team. On `/teams`, nothing. Names truncate with `title`.
  - `IdentityChip()`: accent block with the initial, display name and the role in the current team uppercase (e.g. `BOB · MEMBER`; `NOT A MEMBER` when the role is null on a team page; no role outside a team).
  - `DemoSwitcher()`: `Menu` labelled `Switch demo user` listing the other three of `DEMO_USERS` as `Alice (owner)` etc.; selecting one calls `startDemoSession(key)`; failure shows `ErrorBanner` text in a small popover/inline line.
  - `ThemeToggle()`: button labelled `Switch to dark theme` / `Switch to light theme`.
  - `AccountMenu()`: a `Menu` with no `label` and a text trigger `Account: <display name>` (same accessible name rule as today), items `Edit display name` (opens a `Modal` labelled `Edit display name` with the `Display name` field, `Save`, `Cancel`), `Show RLS panel`/`Hide RLS panel` (regular users), separator, `Log out` (`signOut({ scope: 'local' })`).
  - `Rail(props: { panel: boolean; boardId: string | null; teamId: string | null })`: 380 px column, `bg-surface`; renders `<RlsPanel/>` when `panel`, and `<ActivityFeed boardId teamId/>` when `boardId && teamId`; renders nothing when both are absent.
  - `AppLayout`: `SignBar` on top; below it a grid of `main` (min-width 0, own scrolling) and `Rail` (`panel = isDemoUser(user) || pinned`, ids from `useCurrentRoute`). The board page no longer renders `ActivityFeed` itself (Task 7 removes it there; until then keep exactly one `Activity` landmark by removing it from `BoardPage` in this task).
  - `NotFoundPage()`: sign-bar-styled page with heading `Not found`, text, and links `Go to the landing page` (and `Open my teams` when signed in). Replaces `Placeholder` in `App.tsx`.

- [ ] **Step 1: Write the failing e2e** `shell.spec.ts`:
  - `demo user switches identity from the sign bar`: `demoLogin(page, 'Bob (member)')`; click `Switch demo user`, menu item `Victor (viewer)`; expect the `Account: Victor` button.
  - `route trail links back to the team`: as Bob on the board, `getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Acme Demo Team' })` click → URL `/teams/<uuid>`, heading `Acme Demo Team`.
  - `theme toggle persists`: signed in as a regular user on `/teams`, click `Switch to dark theme` → `html[data-theme="dark"]`; reload → still dark; click `Switch to light theme` → light.
  - `no stored theme follows the system`: new context with `colorScheme: 'dark'` → `html[data-theme="dark"]`.
  - `unknown route shows a way back`: `page.goto('/nope')` → heading `Not found`, link `Go to the landing page` navigates to `/`.
  - `a long board name does not push the identity chip off-screen`: regular user creates a team and a board named with 80 `x` characters (the `boards.name` limit); on the board, the `Account` button's bounding box right edge ≤ viewport width.

- [ ] **Step 2: Run to see failures**

Run: `npx playwright test e2e/shell.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** the shell per the Interfaces block. Sign bar colours come from the `signbar-*` utilities in both themes.

- [ ] **Step 4: Run the shell spec and every spec that touches the header**

Run: `npm run test:e2e`
Expected: PASS (the shell touches every signed-in page).

- [ ] **Step 5: Commit**

```bash
git add web/src/shell web/src/auth web/src/App.tsx web/src/demo/useCurrentTeamId.ts web/src/boards/BoardPage.tsx web/e2e
git commit -m "feat(web): app shell with route trail, identity switcher, theme toggle and rail"
```

---

### Task 4: Demo logins land on the user's demo board

**Files:**
- Create: `supabase/migrations/20261216000100_demo_home_board.sql`
- Create: `supabase/tests/database/150-demo-home-board.test.sql`
- Modify: `web/src/lib/database.types.ts` (regenerate)
- Create: `web/src/demo/DemoHome.tsx`
- Modify: `web/src/demo/session.ts` (`window.location.assign('/demo')`), `web/src/App.tsx` (route `/demo` inside `RequireAuth`, outside `AppLayout` is fine), `web/src/shell/SignBar.tsx`, `web/e2e/demo.ts`, `web/e2e/shell.spec.ts`
- Test: `web/e2e/demo-home.spec.ts`

**Interfaces:**
- Consumes: Task 3 shell (route trail, `DemoSwitcher`, product mark link).
- Produces:
  - SQL `public.demo_home_board_id() returns uuid`, `language sql stable security invoker set search_path = ''`, granted to `authenticated` only (revoke from `public, anon`). Returns the first board, ordered by `b.is_public, b.created_at, b.id`, of a team with `t.is_demo` where the caller is in `public.team_members` (`tm.user_id = (select auth.uid())`); null otherwise. The membership join is required because `boards_select_public` lets everyone read Acme's public board.
  - Route `/demo` → `DemoHome`: calls `supabase.rpc('demo_home_board_id')`, then `<Navigate replace>` to `/boards/<id>` or `/teams` when null or on error; renders a minimal "Opening your board…" status meanwhile.
  - The sign bar product mark links to `/demo` for demo users; `shell.spec`'s switch test additionally expects heading `Product Launch`.
  - `demoLogin(page, who)` in `e2e/demo.ts` now expects `/\/boards\/[0-9a-f-]{36}$/`.

- [ ] **Step 1: Write the failing pgTAP test** `150-demo-home-board.test.sql`, following `120-demo-experience.test.sql`: use the already-seeded demo world (do not clear or reseed it), and act as a demo user by setting `request.jwt.claims` from `profiles.demo_key` the way that file does (`tests.authenticate_as` only knows `@test.local` users); use `tests.create_user('carol')` + `tests.authenticate_as('carol')` only for the regular user. The seeded boards share one `created_at`, so the `is_public`-first ordering is what makes the result deterministic. Assertions:
  - `is(demo_home_board_id(), tests.id_of('boards','Product Launch'))` as alice, bob and victor;
  - `is(demo_home_board_id(), tests.id_of('boards','Ideas'))` as eve;
  - `is(demo_home_board_id(), null)` as a regular user `carol`;
  - `ok(not has_function_privilege('anon', 'public.demo_home_board_id()', 'execute'))`.

- [ ] **Step 2: Run it to see it fail**

Run (repo root): `supabase test db`
Expected: FAIL in `150-demo-home-board` (function does not exist).

- [ ] **Step 3: Write the migration**, then `supabase db reset` (or `supabase migration up`) and regenerate types: `cd web && npm run gen:types`.

- [ ] **Step 4: Run pgTAP**

Run: `supabase test db`
Expected: all PASS.

- [ ] **Step 5: Write the failing e2e** `demo-home.spec.ts`:
  - for each of Alice, Bob, Victor: after `demoLogin`, `getByRole('heading', { name: 'Product Launch' })` is visible;
  - Eve: heading `Ideas` visible;
  - a regular user (`signUp`) visiting `/demo` ends at `/\/teams$/`.

- [ ] **Step 6: Implement** `DemoHome`, the route and the `session.ts` redirect; update `e2e/demo.ts`.

- [ ] **Step 7: Run e2e for demo flows**

Run: `npm run test:e2e`
Expected: PASS. `landing.spec` and `demo-tabs.spec` find the team links (`Acme Demo Team`, `Eve's Side Project`) in Task 3's route trail on the board page, so they need no change; if one still fails, fix the flow, not the assertion.

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/20261216000100_demo_home_board.sql supabase/tests/database/150-demo-home-board.test.sql web/src/lib/database.types.ts web/src/demo web/src/App.tsx web/src/shell/SignBar.tsx web/e2e
git commit -m "feat: demo logins land on the user's demo board"
```

---

### Task 5: RLS panel redesign (departures line, "you cannot", show all)

**Files:**
- Create: `web/src/demo/headline.ts`, `web/src/demo/cannot.ts`
- Modify: `web/src/demo/RlsPanel.tsx`
- Test: `web/src/demo/headline.test.ts`, `web/src/demo/cannot.test.ts`, additions to `web/e2e/forbidden.spec.ts`

**Interfaces:**
- Consumes: `Attempt`, `OUTCOME_TEXT`, `GUARDS` (`explain.ts`), `capabilityRows`, `ACTION_LABELS` (`capabilities.ts`), `Role`, `useTeam` (for `is_demo`), Task 2 `Switch`.
- Produces:
  - `attemptHeadline(a: Attempt): { word: string; tone: 'allowed' | 'filtered' | 'rejected' | 'guard' | 'error' }` with words exactly: allowed → `ALLOWED`; filtered → `FILTERED · 0 ROWS`; rejected → `REJECTED · 42501`; guard → `BLOCKED BY GUARD`; error → `FAILED`.
  - `CANNOT_GROUPS: { id: string; actions: Action[]; phrase: string; ownPhrase?: string }[]` and `cannotPhrases(role: Role | null, opts: { demoTeam: boolean }): string[]`:
    - role null → `["You're not in this team: you see only its public boards."]`;
    - otherwise, for each group in order: if every action is `no` for the role → `phrase`; else if every action is `no` or `own` and at least one is `own` → `ownPhrase` (skip if undefined); else skip;
    - collapse: when every action of the board-content groups (`board.create board.rename board.delete board.publish column.create column.edit column.delete card.create card.edit card.move card.delete comment.edit comment.delete attachment.delete`) is `no`, those groups are replaced by the single phrase `change anything on the board`, placed where the first of them would be (viewer → `['manage the team', 'change anything on the board', 'comment', 'upload files']`, matching spec §8.6);
    - when `opts.demoTeam && role === 'owner'`, append the demo-guard locks: `delete the team`, `change team membership`, `manage invites`, `delete boards`, `change board visibility` (README "Rules that are not RLS").
    - Groups (in order): manage the team (`team.rename team.delete members.manage members.remove invites.manage invites.revoke`) → `manage the team`; boards structure (`board.create board.rename`) → `create or rename boards`; board admin (`board.delete board.publish`) → `delete boards or make them public`; columns (`column.create column.edit`) → `add or rename columns`; `column.delete` → `delete columns`; cards (`card.create card.edit card.move`) → `create, edit or move cards`; `card.delete` → `delete cards` / own `delete others' cards`; `comment.create` → `comment`; `comment.edit` → `edit comments` / own `edit others' comments`; `comment.delete` → `delete comments` / own `delete others' comments`; `attachment.upload` → `upload files`; `attachment.delete` → `delete files` / own `delete others' files`.
- RLS panel layout (top to bottom, spec §8.6): `Switch` "Try forbidden actions" with its description; the `role="status"` "Last attempt" block: condensed headline (`attemptHeadline`, coloured by tone), action label in condensed uppercase, then the existing texts (OUTCOME_TEXT or guard title + description, message, the "On a regular team…" line, policy name in `font-mono live-ink`, comment) with `using`/`with check` inside a `<details>` "Show SQL" (collapsed); before any attempt, the empty state `Turn on Try forbidden actions, then try something your role can't do, like deleting someone else's card.`; then, only when a team is in context (`teamId !== null`, as the table is today), `As <Name> (<role>) you cannot` with `cannotPhrases` joined by ` · ` (or `Nothing is locked for your role here.` when empty) and a `<details>` "Show all permissions" containing today's table; the "Signed in as" and "Role in this team" lines are removed (the sign bar shows them). `aria-label="RLS demo panel"` stays on the `aside`.
- Flip motion: when `attempt.at` changes, the headline gets a CSS keyframe class (vertical flip-in per character group, < 400 ms); none under reduced motion.

- [ ] **Step 1: Write the failing unit tests**
  - `headline.test.ts`: one assertion per outcome with the exact words above.
  - `cannot.test.ts`:
    - `it('never claims a role cannot do something it can')`: for each role in `['owner','member','viewer']`, every action in every shown group is not `yes` in `capabilityRows(role)`.
    - `it('covers every forbidden action')`: for each role, every row with `allowed !== 'yes'` belongs to a group whose phrase or ownPhrase is in `cannotPhrases(role, { demoTeam: false })`.
    - `member` exact list: `['manage the team', 'delete boards or make them public', 'delete columns', "delete others' cards", "edit others' comments", "delete others' comments", "delete others' files"]` (adjust only if `permissions.ts` says otherwise; the two contract tests above are the authority, and the exact list must then be updated to match).
    - `viewer` exact list: `['manage the team', 'change anything on the board', 'comment', 'upload files']` (the contract tests treat collapsed groups as covering their actions).
    - outsider (null) returns the single sentence; demo owner list ends with the five guard locks.

- [ ] **Step 2: Run to see them fail**

Run: `npm run test:unit -- src/demo`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement** `headline.ts`, `cannot.ts` and the new `RlsPanel` markup.

- [ ] **Step 4: Add e2e assertions** to `forbidden.spec.ts`: after the existing filtered attempt, `panel` contains `FILTERED · 0 ROWS`; after the viewer's rejected insert, `panel` contains `REJECTED · 42501`; and new test `last attempt is visible without scrolling at 1440×900`: `page.setViewportSize({ width: 1440, height: 900 })`, demo Alice (second context) creates a card `Alice's <suffix>` on Product Launch; demo Bob, `Try forbidden actions` checked, opens it, `Delete card` → `Confirm delete` (RLS filters it: Bob is not the creator), close; the `Last attempt` status bounding box bottom ≤ 900 and top ≥ 0 without scrolling.

- [ ] **Step 5: Run**

Run: `npm run test:unit && npx playwright test e2e/forbidden.spec.ts e2e/public-board.spec.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add web/src/demo web/e2e/forbidden.spec.ts
git commit -m "feat(web): RLS panel as a departures line with a per-role 'you cannot' summary"
```

---

### Task 6: Activity feed redesign (departures rows, bounded, LIVE row)

**Files:**
- Create: `web/src/boards/departures.ts`, `web/src/boards/DepartureRow.tsx`
- Modify: `web/src/boards/ActivityFeed.tsx` (`vitest.config.ts` already includes `*.test.tsx` and stays `node`)
- Test: `web/src/boards/departures.test.ts`, `web/src/boards/DepartureRow.test.tsx`

**Interfaces:**
- Consumes: `describeActivity`, `useActivity`, `useMembers`, `useColumns` (existing).
- Produces:
  - `departureTime(iso: string, now: Date): string` → `NOW` if under 60 s old; `HH:MM` (24-hour, local, zero-padded) if the same local day; otherwise `D Mon` (e.g. `14 Dec`).
  - `entryStatus(entry: { succeeded: boolean }): 'DONE' | 'DENIED'`.
  - `type LiveEntry = { id: string; actorName: string; text: string }` (part 2 fills it).
  - `DepartureRow(props: { time: string; dateTime?: string; text: string; status: 'DONE' | 'DENIED' | 'LIVE' })` → `<li>` with a `<time>` (condensed, tabular), the text, and the status word coloured `allowed` / `rejected` / `live-ink`.
  - `ActivityFeed(props: { boardId: string; teamId: string; live?: LiveEntry[] })`: `aside aria-label="Activity"`, heading `Departures · Activity` styled condensed (heading text exactly `Activity` is not required by tests; keep the `aside` name), live rows first with `time="NOW"` and status `LIVE`, then the latest `FEED_PAGE = 8` entries and a `Show more` button adding 8 at a time (hidden when all are shown).

- [ ] **Step 1: Write the failing tests**
  - `departures.test.ts`: with `now = new Date(2026, 11, 16, 14, 30, 0)`: 30 s earlier → `NOW`; `14:06` same day → `14:06`; `2026-12-14T10:00` → `14 Dec`; `entryStatus({ succeeded: false }) === 'DENIED'`, `true` → `DONE`.
  - `DepartureRow.test.tsx` (node environment, `renderToStaticMarkup` from `react-dom/server`): a LIVE row's markup contains `LIVE` and the text; a DENIED row contains `DENIED`.

- [ ] **Step 2: Run to see them fail**

Run: `npm run test:unit -- src/boards`
Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run unit tests and the specs reading the feed**

Run: `npm run test:unit && npx playwright test e2e/realtime.spec.ts e2e/forbidden.spec.ts e2e/public-board.spec.ts`
Expected: PASS (the feed's `listitem`s and `moved "Live" from To do to Done` text still appear).

- [ ] **Step 5: Commit**

```bash
git add web/src/boards/departures.ts web/src/boards/departures.test.ts web/src/boards/DepartureRow.tsx web/src/boards/DepartureRow.test.tsx web/src/boards/ActivityFeed.tsx
git commit -m "feat(web): activity feed as a bounded departures board with a LIVE row type"
```

---

### Task 7: Board page (header, menus, confirms, public link, column modules, card face, drag preview)

**Files:**
- Create: `web/src/boards/CardFace.tsx`
- Modify: `web/src/boards/BoardPage.tsx`, `web/src/boards/ColumnView.tsx`, `web/src/boards/CardTile.tsx`
- Test: `web/src/boards/CardFace.test.tsx`, additions to `web/e2e/board.spec.ts`

**Interfaces:**
- Consumes: Task 2 `Menu`, `MenuItem`, `MenuSeparator`, `ConfirmDialog`, `buttonClass`, `fieldClass`; Task 1 utilities.
- Produces:
  - `CardFace(props: { title: string; assigneeName: string | null; avatar?: ReactNode; live?: { actor: string; verb: string } })`: presentational card body: 4px left edge (neutral `line`; live colour when `live`), title (reading voice, `break-words min-w-0`, clamps to 3 lines, full title in `title` attribute), then either `avatar` (the public board passes its `PersonName`, which keeps the https-only `<img>`) or an initial avatar plus the assignee name as text, and when `live` is set a live-coloured outline and a condensed tag reading `` `${actor} is ${verb}` `` (e.g. `Dan is moving this`). No `data-testid`. Comment and attachment counts are left out (spec §8.4 "when cheap": they need an extra query per card; revisit in part 3).
  - `CardTile` keeps the `<li><button data-testid="card">` structure, renders `CardFace`, and while `isDragging` renders as a placeholder (dashed `line` outline, content `opacity-0` — not `invisible`, which would empty its accessible name and inner text). The column under the pointer during a drag gets a highlighted outline (`isOver` from `useDroppable`).
  - Empty, loading and error states on the board: an empty column shows a muted `No cards yet` line; loading shows column skeletons; errors keep `ErrorBanner`.
  - `BoardPage`: header row with the board name `h1`, a `Public` marker and, when public, the `Public link` read-only input plus a `Copy link` button (`navigator.clipboard.writeText`, label changes to `Copied` for 2 s; on failure select the input); `Board menu` as a `Menu` with `Rename board`, `Make board public`/`Make board private`, `MenuSeparator`, `Delete board` (danger). `Back to team` link is removed (the route trail replaces it). Rename stays an inline form. Delete uses `ConfirmDialog label="Delete board" confirmLabel="Delete board"` with the existing message.
  - The board area is its own horizontally scrolling region (`overflow-x-auto`, `scroll-snap-type: x mandatory` below 640 px), columns are fixed modules `w-[300px]` with `gap-5`; the page never scrolls horizontally as a whole.
  - `ColumnView`: header tab `bg-column-head text-column-head-ink` with the condensed uppercase name and a count badge (accent fill, `onAccent` text); `Column menu` as a `Menu` with `portal={false}` (e2e finds its items inside the column region); delete via `ConfirmDialog label="Delete column" confirmLabel="Delete column"`; `Add card` restyled; region `aria-label={column.name}` unchanged.
  - DnD: `onDragStart` stores the active card id; `<DragOverlay>` renders `<div data-testid="drag-overlay"><CardFace …/></div>` lifted (shadow, slight rotation, none under reduced motion); `onDragEnd`/`onDragCancel` clear it. `onDragEnd` logic stays as is.

- [ ] **Step 1: Write the failing tests**
  - `CardFace.test.tsx` (`renderToStaticMarkup`): with `live: { actor: 'Dan', verb: 'moving this' }` markup contains `Dan is moving this`; without `live` it does not contain ` is `; with `assigneeName: 'Bob'` it contains `Bob`.
  - `board.spec.ts` additions:
    - `dragging shows a preview`: two cards; `page.mouse.down()` on `First`, move 40 px in steps; expect `getByTestId('drag-overlay')` visible containing `First`; continue the drag into `In progress` and release; card is in `In progress`; overlay count 0.
    - `the board scrolls instead of clipping columns`: add 4 columns (7 total) at the default viewport; the last column region `scrollIntoViewIfNeeded()` then is fully inside the viewport, and `getByRole('complementary', { name: 'Activity' })` is still visible; `document.documentElement.scrollWidth <= window.innerWidth`.
    - `a long card title stays inside its column`: add a card with 120 `x` characters; its card button's bounding box width ≤ the `To do` region's width.
    - `copy the public link`: `context.grantPermissions(['clipboard-read', 'clipboard-write'])`; owner makes the board public, clicks `Copy link`, button reads `Copied`.
    - The existing `rename and delete a board` and `deleting a column asks for confirmation first` keep passing unchanged.

- [ ] **Step 2: Run to see failures**

Run: `npm run test:unit -- src/boards && npx playwright test e2e/board.spec.ts`
Expected: new tests FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run**

Run: `npm run test:unit && npm run test:e2e`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/boards web/e2e/board.spec.ts
git commit -m "feat(web): board page with column modules, card faces, drag preview and confirm modals"
```

---

### Task 8: Card dialogs on the shared modal

**Files:**
- Modify: `web/src/cards/CardDialog.tsx`, `web/src/cards/Attachments.tsx`, `web/src/cards/Comments.tsx` (styles only), `web/src/public/PublicBoardPage.tsx` (`PublicCardDialog` only)
- Test: `web/e2e/card.spec.ts` additions

**Interfaces:**
- Consumes: Task 2 `Modal`, `ConfirmDialog`, `buttonClass`, `fieldClass`.
- Produces:
  - `CardDialog` renders inside `Modal label={card.title}` (or `Card not found`) with `open` true while mounted and `onClose` = the existing close. Layout per spec §8.5: title/description main column; assignee and column selects; actions row with `Save` and `Close`, and `Delete card` separated by space. `Delete card` opens `ConfirmDialog label="Delete card" message="Delete this card? This cannot be undone." confirmLabel="Confirm delete"` stacked over the card dialog; Cancel/Escape there returns focus into the card dialog.
  - `PublicCardDialog` uses `Modal` the same way.
  - Field and comment/attachment styles from `styles.ts`; native `<select>`s styled with `fieldClass` (no stock look).

- [ ] **Step 1: Write the failing e2e** in `card.spec.ts`:
  - `Escape closes the card dialog and returns focus to the card`: open `Task one`, press Escape → dialog count 0; `getByRole('button', { name: 'Task one' })` is focused (`toBeFocused()`).
  - `clicking the backdrop closes the card dialog`: open, `page.mouse.click(5, 300)` (left of a centred dialog) → dialog count 0.
  - `Escape in the delete confirm closes only the confirm`: open `Task one`, `Delete card` → dialog `Delete card` visible; Escape → `Delete card` dialog count 0, `Task one` dialog still visible and contains the focused element.
  - Existing delete flow (`Delete card` then `Confirm delete`) still passes: `Confirm delete` now lives in the `Delete card` dialog, so update that one locator from `dialog.getByRole(...)` to `page.getByRole('dialog', { name: 'Delete card' }).getByRole('button', { name: 'Confirm delete' })`.

- [ ] **Step 2: Run to see failures**

Run: `npx playwright test e2e/card.spec.ts`
Expected: new tests FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run**

Run: `npm run test:e2e`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/cards web/src/public/PublicBoardPage.tsx web/e2e/card.spec.ts
git commit -m "feat(web): card dialogs on a native modal with Escape, backdrop close and focus return"
```

---

### Task 9: Landing page

**Files:**
- Modify: `web/src/landing/LandingPage.tsx`
- Create: `web/src/landing/gates.ts`
- Test: `web/src/landing/gates.test.ts`, `web/e2e/landing.spec.ts` additions

**Interfaces:**
- Consumes: `DEMO_USERS`, `startDemoSession`, `useDemoPublicBoardId`, Task 1/2 styles; `SignBar` is not used here (the landing has its own dark sign header with the product mark, no route or identity).
- Produces:
  - `GATES: Record<DemoUserKey, { gate: 'A' | 'B' | 'C' | 'D'; summary: string }>` with summaries: alice `Owns Acme Demo Team. RLS allows everything; the demo guard still locks membership and board deletion.`; bob `Member. Creates and edits boards, columns and cards, but can't delete others' cards.`; victor `Viewer. Read-only: every write is rejected or filtered by RLS.`; eve `Outsider. Not in Acme: its private boards never reach her, not even through Realtime.`
  - Page: sign header; the heading `Team Kanban` and the sentence `A team Kanban board that demonstrates Supabase Row Level Security.`; four equal gate tiles in one row ≥ 1024 px (2×2 below, 1 column below 480 px), each a `<button>` whose accessible name is exactly `Log in as <Name> (<label>)` (gate letter and summary in `aria-describedby`, not in the name); secondary links `View a public demo board`, `Sign up`, `Log in`, `View the code on GitHub`, and `Open my teams` when signed in; a three-item "What you'll see" strip (RLS rejects or filters real requests; ghosts work the board every few minutes; the shared world resets daily at 03:01 UTC) linking the README anchors `#how-authorization-works`, `#try-it`, `#try-it`. No invented claims.

- [ ] **Step 1: Write the failing tests**
  - `gates.test.ts`: `Object.keys(GATES)` equals the `DEMO_USERS` keys; gate letters are `A B C D` in `DEMO_USERS` order.
  - `landing.spec.ts`: `the four demo gates share one row on desktop`: at 1440×900 the four `Log in as …` buttons have equal `y` (±2 px) and equal widths (±2 px).

- [ ] **Step 2: Run to see failures**

Run: `npm run test:unit -- src/landing && npx playwright test e2e/landing.spec.ts`
Expected: new tests FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run**

Run: `npm run test:unit && npx playwright test e2e/landing.spec.ts e2e/demo-home.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/landing web/e2e/landing.spec.ts
git commit -m "feat(web): landing page with four demo gates"
```

---

### Task 10: Remaining pages (teams, team, settings, auth, invite, public board)

**Files:**
- Modify: `web/src/teams/TeamsPage.tsx`, `web/src/teams/TeamPage.tsx`, `web/src/teams/TeamSettingsPage.tsx`, `web/src/auth/AuthLayout.tsx`, `web/src/auth/LoginPage.tsx`, `web/src/auth/SignupPage.tsx`, `web/src/auth/RequireAuth.tsx`, `web/src/invites/InvitePage.tsx`, `web/src/public/PublicBoardPage.tsx`, `web/src/components/ErrorBanner.tsx`
- Test: `web/e2e/pages.spec.ts`

**Interfaces:**
- Consumes: Tasks 1–2 styles and primitives; Task 7 `CardFace` (public board cards).
- Produces:
  - Teams: list of team tiles (name link + role marker); `Create team` keeps its inline form (it may lose `role="dialog"`; no test needs it).
  - Team: board tiles with a `Private`/`Public` marker; `Settings` link; `New board` inline form.
  - Settings: restyled sections; a `Back to <team name>` link at the top; delete confirmation via `ConfirmDialog label="Confirm delete team" confirmLabel="Delete team"` with the existing message.
  - `AuthLayout(props: { title: string; children: ReactNode })` keeps its exports (`inputClass`, `primaryButtonClass` re-exported from `styles.ts`), and adds a dark sign header with the product mark linking to `/` plus a `Back to the demo` link.
  - Invite: same layout; existing links kept.
  - `RequireAuth` loading state styled (`role="status"`, "Loading…").
  - Public board: board styling of Task 7 (read-only columns using `CardFace` with `avatar={<PersonName …/>}`, so `public-board.spec`'s three avatar `<img>`s and its `main img` count of 0 after a `javascript:` avatar keep their meaning), a slim banner whose text is `Public board — read-only view. Anyone with this link can see it. RLS for the anon role lets you read only.` (the first two sentences are asserted by `public-board.spec.ts:60`; this is a deliberate small deviation from the spec's wording), and a link `Back to the landing page` for logged-out visitors (the existing footer link).
  - `ErrorBanner` styled as a `role="alert"` box with `rejected` accents; its text output unchanged.

- [ ] **Step 1: Write the failing e2e** `pages.spec.ts`:
  - `every signed-in page has a way back up`: regular user creates team `Nav Team` and board `Nav Board`; from the board, the breadcrumb `Nav Team` link → team page; from settings, link `Back to Nav Team` → team page; from `/teams/<id>`, the sign bar product link → `/teams`.
  - `login page links back to the landing page`: `/login` → link `Back to the demo` navigates to `/`.
  - `public board banner for logged-out visitors`: open the demo public board link from `/`; text `RLS for the anon role lets you read only.` visible; link `Back to the landing page` → `/`.

- [ ] **Step 2: Run to see failures**

Run: `npx playwright test e2e/pages.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run the whole e2e suite**

Run: `npm run test:e2e`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/teams web/src/auth web/src/invites web/src/public web/src/components web/e2e/pages.spec.ts
git commit -m "feat(web): restyle teams, settings, auth, invite and public board pages"
```

---

### Task 11: Responsive (drawer and departures strip below 1024 px, compact route below 640 px)

**Files:**
- Create: `web/src/shell/useMediaQuery.ts`, `web/src/shell/RlsStrip.tsx`, `web/src/shell/RailDrawer.tsx`
- Modify: `web/src/auth/AppLayout.tsx`, `web/src/shell/SignBar.tsx`, `web/src/shell/RouteTrail.tsx`
- Test: `web/e2e/responsive.spec.ts`

**Interfaces:**
- Consumes: Task 2 `Modal` (`variant="sheet"`), Task 3 `Rail`, Task 5 `attemptHeadline`, `useLastAttempt`.
- Produces:
  - `useMediaQuery(query: string): boolean` (`useSyncExternalStore` over `matchMedia`).
  - At `(min-width: 1024px)` the layout is unchanged (Task 3 rail). Below it, the `Rail` is **not rendered** in the page (so there is never a second `Last attempt` status or `Activity` landmark); instead:
    - `RlsStrip`: shown only when the panel applies (`isDemoUser || pinned`) and an attempt exists; a full-width sticky button under the sign bar, accessible name `Open RLS panel`, showing `attemptHeadline(a).word`, the action label and the first likely policy name in one row (truncated). No `role="status"`.
    - A sign-bar button `RLS & activity` (panel users) or `Activity` (others, on board pages) opens `RailDrawer` = `Modal variant="sheet" label="Side panel"` containing `<Rail …/>`. Clicking `RlsStrip` opens the same drawer.
  - Below 640 px `RouteTrail` shows only the current segment, preceded by a back-arrow link (`aria-label="Back to <parent name>"`) to the parent route; identity chip shows only the initial block plus role.

- [ ] **Step 1: Write the failing e2e** `responsive.spec.ts`:
  - `two tabs side by side keep the departures line visible` at 720×900: demo Bob on Product Launch; open `RLS & activity`, check `Try forbidden actions`, close the drawer (Escape); open a card created by someone else, `Delete card`, `Confirm delete`, close it; `Open RLS panel` strip is visible and contains `FILTERED · 0 ROWS`; clicking it opens the drawer whose `Last attempt` status contains `Filtered out by RLS`; exactly one `Last attempt` status exists on the page.
  - `phone width` at 390×844: demo Victor; breadcrumb shows a link named `Back to Acme Demo Team`; the four landing gates stack (distinct `y` values) on `/`; `document.documentElement.scrollWidth <= 390` on the board.

- [ ] **Step 2: Run to see failures**

Run: `npx playwright test e2e/responsive.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run**

Run: `npm run test:e2e`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/shell web/src/auth/AppLayout.tsx web/e2e/responsive.spec.ts
git commit -m "feat(web): drawer and departures strip on narrow screens"
```

---

### Task 12: Accessibility checks, full verification, Impeccable finish and DESIGN.md

**Files:**
- Modify: `web/package.json`, `web/package-lock.json` (add dev `@axe-core/playwright`)
- Create: `web/e2e/a11y.spec.ts`
- Create (by the documenter): `DESIGN.md`, `.impeccable/design.json`
- Modify: any source file the checks or the finish review require

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Write the failing a11y spec** `a11y.spec.ts`, parameterised over `theme of ['light', 'dark']` (set with `page.addInitScript(t => localStorage.setItem('theme', t), theme)`):
  - axe (`new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze()`) reports `violations` equal to `[]` on: `/`, `/login`, `/teams` (regular user), demo Bob's board, the same board with a card dialog open, the board with the `Board menu` open (owner Alice), and the demo public board logged out.
  - `focus is visible`: Tab until a card button is focused on the board; its computed `outline-style` is not `none` and `outline-width` ≥ 2 px; same for the `Switch demo user` button in the sign bar (light theme included).
  - `keyboard moves a card`: on a regular user's own board (not the shared demo board), focus a card, Space, ArrowRight, Space (dnd-kit keyboard sensor) → the card is in the next column.
  - `menus and dialogs work from the keyboard`: focus `Board menu`, Enter opens it, ArrowDown moves to the next item, Escape closes it and focus is back on `Board menu`; open a card with Enter, Tab 30 times and assert focus never leaves the dialog, Escape returns focus to the card.

- [ ] **Step 2: Run to see failures, fix them**

Run: `npm i -D @axe-core/playwright && npx playwright test e2e/a11y.spec.ts`
Fix every violation in source (contrast nudges stay within the Task 1 rules and the token test).

- [ ] **Step 3: Full verification**

Run (from `web/`): `npm run lint && npm run typecheck && npm run test:unit && npm run build && npm run test:integration && npm run test:e2e`, and from the repo root `supabase test db` and `node --test scripts/gen-rls-docs.test.mjs && node scripts/gen-rls-docs.mjs --check`.
Expected: all PASS. Also `! grep -rn "SERVICE_ROLE\|service_role" web/src` prints nothing.

- [ ] **Step 4: Impeccable capture and detector**

With `npm run dev` running: `"$IMPECCABLE/scripts/impeccable" first-viewport http://127.0.0.1:3000/ --thesis 'main' --action 'button[aria-label^="Log in as"], main button' --capture .impeccable/review` for the landing (adjust the selectors to the built markup; the command requires `--thesis` and `--action`), and capture the board at 1440×900 and 390×844 in both themes (demo Bob) into `.impeccable/review/` with Playwright. Run `"$IMPECCABLE/scripts/impeccable" detect --json` on `web/src`; fix mechanical findings.

- [ ] **Step 5: Finish review**

Spawn a fresh `impeccable:impeccable-finish-reviewer` agent with: the spec path, PRODUCT.md, the direction contract (surface brief), the two reference sketches, the captures, the detector findings, `$IMPECCABLE/reference/craft-floor.md`, build path `code`, image generation unavailable. Act on its disposition (`fix` → batch fixes, recapture, send back for a verdict pass; `ship` → continue). Report the verdict to the owner as given.

- [ ] **Step 6: Document the design system**

Spawn `impeccable:impeccable-documenter` with project root, `web/src`, the direction contract, PRODUCT.md and the write boundary `DESIGN.md` + `.impeccable/design.json` (new world, so it writes token-bearing files).

- [ ] **Step 7: Commit**

```bash
git add web/package.json web/package-lock.json web/e2e/a11y.spec.ts web/src DESIGN.md .impeccable/design.json
git commit -m "test(web): axe and keyboard checks; docs: DESIGN.md from the shipped build"
```
