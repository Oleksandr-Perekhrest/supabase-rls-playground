# Plan 10: UI polish batch — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the owner's local start script, the three deferred part-2b fixes and five feedback items
(close tab, create-closes, comment count, slower ghosts, one user block in the sign bar).

**Architecture:** All web changes stay inside the existing React app (`web/src`): no new services, no
schema changes. The router moves from `<BrowserRouter>` to a data router so the card dialog can block
Back while dirty. Comment counts ride on the existing cards query (PostgREST count embed) and the
existing Realtime invalidation.

**Tech Stack:** React 19, react-router 8, TanStack Query, Radix dropdown menu, Tailwind, Playwright
e2e, Vitest unit, Supabase Edge Functions (Deno).

**Spec:** `docs/superpowers/specs/2026-12-21-ui-polish-batch-design.md`

## Global Constraints

- Branch `ui-polish-batch` (from `origin/main` after PR #13). Strictly free tier; no new services, no migrations.
- Everything in the repo is English (code, UI copy, commits).
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Ghost delays (ms): move/attempt_move `[6000, 10000]`; edit_title/attempt_edit/create `[8000, 14000]`; comment `[12000, 20000]`. pg_net timeout for the cron call stays 30 000 ms.
- Side-panel tab size/colour as today: 28×72px (`w-7 h-[72px]`), `bg-signbar text-signbar-ink`, mid-height. Accessible names stay "Show side panel…" (open) and "Hide side panel" (close).
- The merged user trigger keeps the accessible name `Account: <display name>` (existing e2e selectors match `/^Account/`).
- Full suites green before each commit that touches them: `cd web && npm run lint && npm run test:unit && npx tsc -b && npm run test:integration && npm run test:e2e`. Bring the local stack up with `./scripts/dev-stack.sh` from the repo root (not `npm run dev:local`, which ends in a foreground vite; Playwright starts its own server). pgTAP untouched.
- Unit-tested modules must not import `lib/supabase` (it throws without env, and the CI unit job has none).
- After editing an Edge Function locally: `docker restart supabase_edge_runtime_supabase-rls-playground`.

## Review Focus

1. **The dialog's own closes must not trip the Back guard.** Save, Delete, Create, Discard and a clean Close all navigate (`setSearchParams(..., { replace: true })`) while `dirty` may still be true for one render; none of them may show "Discard changes?". Pinned by Task 7 tests "Save closes without asking" and "Back on a clean dialog closes the card".
2. **Back on a dirty New card dialog** loses the draft today just like the edit dialog; the guard covers both forms. Pinned in Task 7.
3. **Comment count on the public board (anon).** Anon receives no `activity_log` rows, so a new comment must update the count through the `card_comments` INSERT handler; a deleted comment updates on next load only (accepted). Pinned in Task 3's public-board test.
4. **Phone sheet (360px wide)**: the close tab must be visible and clickable inside the top-layer dialog and not cover the panel's text. Pinned in Task 4.
5. **Long display names and loading role** in the merged trigger: truncates, never pushes the trigger off-screen, role shows `…` while members load (existing shell tests "a long board name does not push the identity chip off-screen" and "no access claim is made while the members load" must keep passing, retargeted at the merged trigger).

---

### Task 1: Local start script + slower ghosts

**Files:**
- Add (already in the working tree, uncommitted): `scripts/dev-stack.sh`, `web/package.json` (`dev:local`), `README.md` paragraph
- Modify: `supabase/functions/ghost-tick/index.ts` (`DELAYS_MS`, ~line 254; update the header comment if it quotes durations)

- [ ] **Step 1:** Commit the three script files as they are: `git add scripts/dev-stack.sh web/package.json README.md && git commit -m "chore: one-command local start (npm run dev:local)"`.
- [ ] **Step 2:** Set `DELAYS_MS` to the values in Global Constraints.
- [ ] **Step 3:** Verify: `docker run --rm -v "$PWD:/app" -w /app denoland/deno:2.9.9 bash scripts/check-functions.sh` passes (deno is not installed locally); restart the edge runtime; invoke one comment action with the real random delay: `curl -s -X POST http://127.0.0.1:54321/functions/v1/ghost-tick -H "apikey: $ANON_KEY" -H "x-cron-secret: $(grep -E '^CRON_SECRET=' supabase/functions/.env | cut -d= -f2-)" -H 'Content-Type: application/json' -d '{"action":"comment"}' -w '\n%{time_total}\n'` (ghost-tick has `verify_jwt: false` and checks only `x-cron-secret`, as in `web/tests/integration/helpers.ts`; anon key from `supabase status`). Expected: 2xx, total time 12–25 s, well under 30 s; the comment row exists.
- [ ] **Step 4:** `npm run test:integration` (`demo-world.test.ts` drives ghost-tick) and `npm run test:e2e -- live.spec.ts` stay green (tests pass `delay_ms`).
- [ ] **Step 5:** Commit `feat(ghosts): ghost actions last twice as long`. Note in the PR body that `ghost-tick` must be redeployed to prod.

### Task 2: Creating a card closes the dialog

**Files:**
- Modify: `web/src/cards/CardDialog.tsx` (`CreateForm`, `CardDialog` props), `web/src/boards/BoardPage.tsx` (~line 635), `web/e2e/cards.ts`, `web/e2e/card.spec.ts`

**Interfaces:** Produces: `CardDialog` without `onCreated`; `CreateForm` closes via `guard.exit()` on success.

- [ ] **Step 1: Failing test.** In `card.spec.ts`, rewrite "Add card is the last tile and opens the full form": after `Create card`, expect `page.getByRole('dialog')` toHaveCount(0), the URL has no `new=`/`card=` param, and `region.getByRole('button', { name: 'Full card' })` visible; then open it and check description "All at once" and assignee saved.
- [ ] **Step 2:** Run `npx playwright test card.spec.ts -g "Add card is the last tile"` → FAIL (edit dialog opens).
- [ ] **Step 3:** Remove `onCreated` from `CardDialog`/`CreateForm`/`BoardPage`; on success (after the `['cards', board.id]` invalidation and `liveAdd.end()`), `if (!guard.isClosed()) guard.exit()`. Keep `markOwn` so the arrival uses the own-action motion.
- [ ] **Step 4:** Update `addCard` in `web/e2e/cards.ts`: no edit dialog to close; wait for the dialog to be gone and the tile to be visible. Also fix the specs that wait for the edit dialog after Create: `card.spec.ts:39-45`, `card.spec.ts:69-70` ("Menu card"), `card.spec.ts:94` ("Kept draft"); grep e2e for other `Create card` clicks. Update the stale comment near `CardDialog.tsx:379` ("dialog switches to the new card").
- [ ] **Step 5:** Full e2e green; commit `feat(web): creating a card closes the dialog`.

### Task 3: Comment count on the card face

**Files:**
- Modify: `web/src/boards/moves.ts` (`Card`), `web/src/boards/api.ts` (`useCards`), `web/src/boards/CardFace.tsx`, `web/src/boards/CardTile.tsx`, `web/src/public/PublicBoardPage.tsx`, `web/src/live/BoardLiveProvider.tsx`, `web/src/ui/icons.tsx`
- Create: `web/src/boards/cardRow.ts` (pure: `CardRow`, `toCard`; no supabase import)
- Test: `web/src/boards/CardFace.test.tsx`, `web/src/boards/cardRow.test.ts` (new), `web/e2e/card.spec.ts`, `web/e2e/public-board.spec.ts`

**Interfaces:**
- `Card` gains `comment_count?: number` (optional so optimistic/fixture cards stay valid).
- In `boards/cardRow.ts`: `export type CardRow = Omit<Card, 'comment_count'> & { card_comments: { count: number }[] }` and `export function toCard(row: CardRow): Card`, mapping `card_comments[0]?.count ?? 0` to `comment_count` and dropping `card_comments`. `useCards` in `boards/api.ts` selects `'…existing columns…, card_comments(count)'` (verified: returns `[{count:n}]`, also for anon on public boards) and maps rows through `toCard`.
- `CardFace` gains prop `commentCount?: number`.
- `CommentIcon(p: P)` in `ui/icons.tsx`.

- [ ] **Step 1: Failing unit tests.** `CardFace.test.tsx`: `commentCount={3}` renders text `3` and an accessible label `3 comments`; `commentCount={1}` → `1 comment`; `commentCount={0}` and undefined render no comment label. `cardRow.test.ts`: `toCard({ ...row, card_comments: [{ count: 2 }] }).comment_count === 2`, `toCard({ ...row, card_comments: [] }).comment_count === 0`, and the result has no `card_comments` key.
- [ ] **Step 2:** `npm run test:unit` → FAIL.
- [ ] **Step 3:** Implement: select + `toCard` in `useCards`; `CardFace` renders a row (icon + number, `text-xs text-muted`; icon and visible number `aria-hidden`, plus `sr-only` "N comment(s)") next to the assignee line when `commentCount > 0`; pass `card.comment_count` from `CardTile` and `PublicBoardPage` (not the drag overlay or the column preview, which have no count).
- [ ] **Step 4:** Live updates in `BoardLiveProvider`: for `activity_log` actions starting with `card_comments.` also push `['cards', boardId]`; in `onComment` (INSERT handler, used by anon on public boards) also `invalidate(['cards', boardId])` when the card is on this board.
- [ ] **Step 5: e2e.** `card.spec.ts` "comment count shows on the card and follows other people's comments": owner + member (via `inviteAndJoin`) on one board; member comments on "Task one"; owner's tile shows `1 comment` without reload; member deletes it; owner's tile shows no comment label. Assert with `toContainText('1 comment')` / `not.toContainText(/comment/)` on the tile. `public-board.spec.ts`: a card with a comment shows `1 comment` to an anonymous visitor; a new comment by the owner appears as `2 comments` without reload.
- [ ] **Step 6:** All suites green; commit `feat(web): comment count on the card face, live`.

### Task 4: The side panel closes with the same tab it opens with; the tab never covers the board

**Files:**
- Modify: `web/src/shell/SidePanelTab.tsx`, `web/src/shell/Rail.tsx`, `web/src/shell/RailDrawer.tsx`, `web/src/auth/AppLayout.tsx`, `web/src/ui/icons.tsx`
- Test: `web/e2e/shell.spec.ts`, `web/e2e/responsive.spec.ts`

**Interfaces:**
- `SidePanelTab({ boardId, direction, onClick, tabRef, placement })` with `direction: 'open' | 'close'` (chevron left/right; label "Show side panel…"/"Hide side panel"; presence count badge on the open tab only, as today) and `placement: 'viewport' | 'rail' | 'sheet'`:
  - `viewport` (open): today's `fixed right-0 top-1/2`.
  - `rail` (close, desktop): `fixed right-[380px] top-1/2` — just outside the rail's left border (the rail is 380px wide).
  - `sheet` (close, phone): rendered inside the sheet dialog, `absolute left-0 top-1/2`; the sheet content gets `pl-7` so nothing sits under it.
- `ChevronRightIcon(p: P)` in `ui/icons.tsx`.
- `Rail` root gets `data-testid="rail"` (tests locate its left edge).
- The sheet close tab carries `data-autofocus` (replaces the removed Close button's). Placing it inside the dialog is required: a modal `<dialog>` is fixed with `overflow: auto`, so a tab outside it would be clipped.
- `Rail` loses `onHide`/`hideRef` (AppLayout renders the close tab instead); `RailDrawer` loses its "Close" text button (heading stays).

- [ ] **Step 1: Failing tests.** `shell.spec.ts` "side panel can be hidden and reopened": the "Hide side panel" button's bounding box has width 28 and height 72 and its right edge equals `getByTestId('rail')`'s left edge (±1px); focus moves between the two tabs as today. `responsive.spec.ts` at 360×740: open the sheet via the tab, "Hide side panel" is visible inside `dialog[name="Side panel"]`, 28×72, clicking it closes the sheet; the dialog has no button named "Close". New test "the side-panel tab does not cover the board", run twice at 1280px wide: rail hidden (open tab) and rail shown (close tab); board with 4 columns scrolled fully right; the last column's right edge ≤ the visible tab's left edge.
- [ ] **Step 2:** Run them → FAIL.
- [ ] **Step 3:** Implement per Interfaces. In `AppLayout`, whenever `hasRail`, add `pr-7` to the `Outlet` wrapper so neither tab (open at the viewport edge, close at the rail's edge) sits over page content.
- [ ] **Step 4:** All suites green (fix other specs that clicked the drawer's "Close"); commit `feat(web): the side panel closes with the same tab it opens with`.

### Task 5: One user block in the sign bar

**Files:**
- Modify: `web/src/shell/AccountMenu.tsx`, `web/src/shell/SignBar.tsx`
- Delete: `web/src/shell/IdentityChip.tsx`, `web/src/shell/DemoSwitcher.tsx` (logic moves into `AccountMenu`)
- Test: `web/e2e/shell.spec.ts`, `web/e2e/a11y.spec.ts` (line ~188 targets the removed `Switch demo user` button for its focus-outline check: retarget at the `/^Account/` trigger), `web/e2e/demo*.spec.ts`, `web/e2e/helpers.ts` as needed

**Interfaces:** `AccountMenu()` renders the whole block. SignBar right side becomes `<ThemeToggle /> <AccountMenu />`.

- [ ] **Step 1: Failing tests** in `shell.spec.ts`:
  - "demo user switches identity from the account menu": as Bob, open `button /^Account: Bob/`; the menu has menuitems `Switch to Victor (…)` etc. for every other demo user (label = `Switch to ${u.name} (${u.label})`), `Edit display name`, `Log out`, and no `Show RLS panel` (demo); pick Victor → trigger reads `/^Account: Victor/`. The page has no button named "Switch demo user".
  - The trigger shows name and role in one element: on a team page the trigger's text contains the name and `owner`; the sign bar has no other element with the name.
  - At 375px wide the trigger shows the initial (no visible name) and still has the full accessible name.
  - Retarget "a long board name does not push the identity chip off-screen" and "no access claim…" at the trigger.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement: trigger = initial square (as in IdentityChip) + `name · role` (hidden below `sm`, truncated at `max-w-[10rem]`, role `…` while pending, `not a member` on a team you are not in, nothing off a team: as IdentityChip does today) + `ChevronDownIcon`; `aria-label` = `Account: ${name}` plus `, ${role}` when known. Menu order: demo switch items (demo only) + separator, Edit display name, Show/Hide RLS panel (non-demo), separator, Log out. The demo switch error banner stays anchored under the trigger.
- [ ] **Step 4:** All suites green (`a11y.spec.ts` included); commit `feat(web): one user block with a menu in the sign bar`.

### Task 6: Comment times stay fresh

**Files:**
- Create: `web/src/lib/useNow.ts`
- Modify: `web/src/cards/Comments.tsx`, `web/src/boards/ActivityFeed.tsx`
- Test: `web/e2e/card.spec.ts`

**Interfaces:** `export function useNow(intervalMs = 30_000): Date` — re-renders the caller every `intervalMs`.

- [ ] **Step 1: Failing e2e** "a fresh comment's time moves on while the dialog stays open": `await page.clock.install()` before sign-up; post a comment; its `time` reads `NOW`; `await page.clock.fastForward(61_000)`; the same `time` no longer reads `NOW`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Add `useNow`; use it in `Comments.tsx` instead of `new Date()` at render and in `ActivityFeed.tsx` instead of its inline interval.
- [ ] **Step 4:** All suites green; commit `fix(web): comment times move on while the dialog is open`.

### Task 7: Back on a dirty card dialog asks first

**Files:**
- Modify: `web/src/App.tsx` (data router), `web/src/cards/CardDialog.tsx` (`useDiscardGuard`, `CardForm`, `CreateForm`)
- Test: `web/e2e/card.spec.ts`

**Interfaces:**
- `App.tsx`: `const router = createBrowserRouter(createRoutesFromElements(...same tree...))` at module level, rendered as `<RouterProvider router={router} />` inside `AuthProvider`. No route or URL changes.
- `useDiscardGuard(dirty, { end, close })` (was `(dirty, leave)`; `end` ends the live signal, `close` navigates; `exit` calls both). It also calls `useBlocker(({ currentLocation, nextLocation }) => dirty && !closedRef.current && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search))` (block any navigation away while dirty and not already leaving). A blocked navigation shows the existing "Discard changes?" confirm; Discard → `closedRef = true`, `end()`, then `blocker.proceed()` (not `close`, the navigation is already happening); the confirm's `onCancel` (Keep editing and Escape) calls `blocker.reset()` when `blocker.state === 'blocked'`.
- Known behaviour, accepted: New card is opened with `replace`, so Back from a dirty New card asks, and Discard proceeds to the page before the board (as a plain Back would). Viewing a card still pushes `?card=`.
- Every programmatic close in `CardForm`/`CreateForm` (save success, delete success, create success) goes through `guard.exit()` so `closedRef` is set before the navigation.

- [ ] **Step 1: Failing e2e** in `card.spec.ts`:
  - "Back on a dirty edit dialog asks first": open "Task one" (from the board, so `?card=` was pushed), change the title, `page.goBack()`; "Discard changes?" shows; Keep editing → dialog still open with the edited title, URL still has `card=`; `goBack()` again → Discard → dialog gone, board visible, card title unchanged.
  - "Back on a clean dialog closes the card": open a card, `goBack()` → dialog gone, no confirm.
  - "Save closes without asking": edit + Save → dialog gone, no confirm; same for Delete and for Create card in the New card dialog.
  - "Back on a dirty New card dialog asks first": type a title in New card, `goBack()` → confirm shows.
- [ ] **Step 2:** Run → the two "asks first" tests FAIL; "Back on a clean dialog" and "Save closes without asking" already pass on BrowserRouter and are regression guards. If `page.goBack()` proves flaky on a blocked navigation, use `page.evaluate(() => history.back())`.
- [ ] **Step 3:** Implement per Interfaces.
- [ ] **Step 4:** Full suites green (every e2e spec runs through the new router); commit `feat(web): Back on a dirty card dialog asks before discarding`.

### Task 8: Docs and wrap-up

- [ ] **Step 1:** In the 2b spec's §7, mark the three items as fixed by this batch (link this plan). Real-Chrome Escape stays the owner's manual check.
- [ ] **Step 2:** Commit `docs: close the part-2b deferred items`.
