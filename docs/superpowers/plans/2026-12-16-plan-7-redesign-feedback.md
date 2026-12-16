# Plan 7: Owner Feedback on the UI Redesign — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the navigation dead ends, make drag and drop behave like a real Kanban board (ordered card drops, column reordering, per-column scroll), and make the side panel closable. All of this lands on branch `ui-redesign-part-1` before it is merged.

**Architecture:** The work is frontend only. No migration, policy or grant changes: `cards.position` and `columns.position` already exist as floats, and `columns_update` already lets owners and members reorder columns.
- Pure ordering helpers in `web/src/boards/moves.ts` (unit-tested) drive a multi-container dnd-kit sortable.
- Cards and columns share one `DndContext`, told apart by `data.type`.
- A new localStorage preference in `web/src/demo/prefs.ts` hides the wide-screen rail.

**Tech Stack:**
- React 19 + Vite + TypeScript
- Tailwind v4 tokens (Plan 6)
- `@dnd-kit/core` + `@dnd-kit/sortable` (already installed)
- TanStack Query 5
- Vitest (node env)
- Playwright e2e

**Spec:** `docs/superpowers/specs/2026-12-16-ui-redesign-feedback-design.md`. It builds on `docs/superpowers/specs/2026-12-16-ui-redesign-shell-design.md`.

## Global Constraints

- All UI text, code, comments and commits are in English. Code style: no semicolons, single quotes. Do not run `prettier --write` with the default config.
- **No schema, policy or grant changes.** No new migration. `database.types.ts` and `policies.generated.json` stay byte-identical.
- No `service_role` in `web/src`. Authorization stays in Postgres. "Try forbidden actions" keeps sending real requests. A rejected or filtered move must roll back its optimistic change and be explained in the Last attempt panel.
- Plan 6's keep-list of accessible names and selectors still binds, verbatim. It is in `docs/superpowers/plans/2026-12-16-plan-6-ui-redesign-shell.md`, Global Constraints, the bullet that starts "Keep these accessible names".
  - In particular: `data-testid="card"` stays on each card button and on nothing else.
  - A card button's inner text is the title, plus the assignee name only when the card is assigned.
  - Regions are named by column name.
  - The `Column menu` button stays.
  - `/` has exactly one heading named `Team Kanban`.
  - Each page renders its own single `<main>`.
- New accessible names this plan adds, all exact:
  - `Hide side panel` (rail close button)
  - `Team Kanban: log out and return to the start` (demo sign-bar mark). The visible text "Team Kanban" must be part of the name (WCAG 2.5.3).
  - `Add card` (column menu item)
  - `Move column <column name>` (column drag handle)
  - `Log in` (link in the public sign bar for logged-out visitors)
- Owner-pinned palette and Plan 6 tokens only: no raw hex, and no `red-*`, `green-*`, `gray-*` or `blue-*`. WCAG 2.2 AA in both themes. `prefers-reduced-motion` disables motion. axe (`web/e2e/a11y.spec.ts`) stays clean in both themes.
- The demo-tab sign-out keeps its full reload to `/` (in `AuthProvider`). The demo tab's storage key is fixed when the client is created. Do not try to make demo logout reload-free.
- Demo board ids change at every reset, so never hard-code ids. Use the helpers in `web/e2e/demo.ts` and `web/e2e/helpers.ts`.
- Unit-tested pure modules (`moves.ts`, `lib/position.ts`, `lib/activity.ts`) must not import `lib/supabase.ts` or `demo/session.ts`. Vitest runs in the node environment.
- Run web commands from `web/`. E2E needs the local stack (`supabase start`, `../scripts/functions-env.sh`, `../scripts/local-env.sh`).
- Every task ends green on all of these: `npm run lint && npm run typecheck && npm run test:unit` and the full `npm run test:e2e`.

## Review Focus

1. **Dropping a card on the area below the last card, or into an empty column.** The card lands last in that column, not nowhere. Task 4 pins this with an e2e test.
2. **A forbidden move by Victor (viewer) with "Try forbidden actions" on.** This covers both a card drag and a column drag. The board snaps back to the server order, and Last attempt explains it. Tasks 4 and 5 pin this with e2e tests.
3. **Realtime refetch during a drag.** Another tab moves a card mid-drag. The drag draft must not be overwritten under the pointer. The draft is local state, and server data applies on drop or cancel. Task 4 adds a unit test showing that `dropPlan` reads positions from the current `cards`, so a stale draft still yields a valid position.
4. **Hiding the rail while "Try forbidden actions" is on.** Forbidden mode must stop counting on wide screens, so forbidden buttons disappear. On a narrow screen the drawer still offers the toggle. Task 2 pins this with an e2e test.
5. **A long column that is taller than the viewport.** Its last card and the "Add card" button can be reached by scrolling inside the column, and the board itself never scrolls vertically. Task 3 pins this with an e2e test.

---

### Task 1: Navigation dead ends (Sign up GitHub, public sign bar, demo mark logout)

**Files:**
- Create: `web/src/auth/GithubButton.tsx`, `web/src/public/PublicSignBar.tsx`
- Modify: `web/src/auth/LoginPage.tsx`, `web/src/auth/SignupPage.tsx`, `web/src/public/PublicBoardPage.tsx`, `web/src/shell/SignBar.tsx`
- Test: `web/e2e/auth.spec.ts`, `web/e2e/public-board.spec.ts`, `web/e2e/shell.spec.ts` (additions)

**Interfaces:**
- Produces: `GithubButton({ next }: { next: string })`.
  - It renders the `Continue with GitHub` button.
  - When `useGithubEnabled()` is false, it also renders the text `GitHub login is not configured here`.
  - It calls `supabase.auth.signInWithOAuth({ provider: 'github', options: { redirectTo: window.location.origin + next } })`. Move this logic out of LoginPage unchanged.
- Produces: `PublicSignBar()`.
  - A `<header>` using the same sign-bar tokens and layout as `SignBar`.
  - The mark is a `Link` to `/`, with a `K` block and visible `Team Kanban` text.
  - Then `ThemeToggle`.
  - For logged-out visitors, a link named `Log in` to `/login?next=<encodeURIComponent(current pathname)>`.
  - For signed-in visitors, `AccountMenu`.
  - No identity chip, no demo switcher, no route trail.

- [ ] **Step 1: Write the failing e2e tests**
  - `auth.spec.ts`, test `sign up offers GitHub`:
    - `page.goto('/signup')`.
    - Expect `getByRole('button', { name: 'Continue with GitHub' })` to be visible.
    - When GitHub is disabled locally (the default), also expect `getByText('GitHub login is not configured here')`.
  - `public-board.spec.ts`, test `public board has a sign bar home link`:
    - Logged out, open the demo public board. Reuse the existing spec's way of finding it.
    - Expect `getByRole('link', { name: /Team Kanban/ })`.
    - Click it, then expect the URL to be `/` and the heading `Team Kanban` to be visible.
    - Back on the public board, expect `getByRole('link', { name: 'Log in' })` with `href` starting `/login?next=%2Fpublic%2Fboards%2F`.
    - Expect exactly one `main` element.
  - `shell.spec.ts`, test `demo mark logs out and returns to the start`:
    - `demoLogin(page, 'Bob')`.
    - Click `getByRole('button', { name: 'Team Kanban: log out and return to the start' })`.
    - Expect the URL to be `/`.
    - Expect `getByRole('button', { name: 'Log in as Bob (member)' })` to be visible.
    - Expect no `Account` button.
  - `shell.spec.ts`, test `regular user mark goes to teams`:
    - Sign up a user (helpers) and visit a team page.
    - The `link` named `Team Kanban` has `href="/teams"`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx playwright test e2e/auth.spec.ts e2e/public-board.spec.ts e2e/shell.spec.ts`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement**
  - Extract `GithubButton` and use it in LoginPage and SignupPage. On SignupPage, place it after the form, matching LoginPage's position.
  - Render `PublicSignBar` at the top of `PublicBoardPage`, outside its `<main>`. Keep the single `<main>`.
  - In `SignBar`, demo users get a `<button>` instead of the `Link`:
    - Visible content stays identical: the `K` block plus `Team Kanban`, which is `sr-only lg:not-sr-only`.
    - `aria-label` is `Team Kanban: log out and return to the start`.
    - `onClick={() => void supabase.auth.signOut({ scope: 'local' })}`. AuthProvider already performs the demo-tab reload to `/`.
  - Regular users keep `<Link to="/teams">`, named `Team Kanban`.

- [ ] **Step 4: Run to pass**

Run: the same command. Then run the full `npm run lint && npm run typecheck && npm run test:unit && npm run test:e2e`.
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/auth/GithubButton.tsx web/src/auth/LoginPage.tsx web/src/auth/SignupPage.tsx web/src/public/PublicSignBar.tsx web/src/public/PublicBoardPage.tsx web/src/shell/SignBar.tsx web/e2e/auth.spec.ts web/e2e/public-board.spec.ts web/e2e/shell.spec.ts
git commit -m "feat(web): GitHub on sign up, public sign bar, demo mark logs out"
```

### Task 2: Closable side panel

**Files:**
- Modify: `web/src/demo/prefs.ts`, `web/src/shell/Rail.tsx`, `web/src/auth/AppLayout.tsx`, `web/src/shell/SignBar.tsx`
- Test: `web/e2e/shell.spec.ts`, `web/e2e/forbidden.spec.ts` (additions)

**Interfaces:**
- Produces: `useRailHidden(): [boolean, (hidden: boolean) => void]` in `prefs.ts`.
  - It uses the same external store as `usePanelPinned`.
  - The localStorage key is `side-panel-hidden`, with value `'1'` when hidden. The default is visible.
- Changes: `useShowAction` treats the panel as visible only when `(isDemoUser(user) || pinned) && !(railHidden && wide)`, where `wide = useMediaQuery('(min-width: 1024px)')`. Below 1024px the drawer still holds the toggle, so the hidden preference does not apply there.
- Changes:
  - `Rail` takes `onHide?: () => void`. When it is given (variant `rail` only), it renders a top-row button named `Hide side panel`, using an authored SVG close icon from `web/src/ui/icons.tsx`.
  - `SignBar`'s existing `onOpenSidePanel` button (`RLS & activity` / `Activity`) is also passed on wide screens when the rail is hidden.

- [ ] **Step 1: Write the failing e2e tests** in `shell.spec.ts`.
  - Test `side panel can be hidden and reopened`, at 1440×900:
    - `demoLogin(page, 'Bob')`.
    - Expect `complementary` named `RLS demo panel`.
    - Click `Hide side panel`. Expect the panel and `complementary` `Activity` to have count 0.
    - Expect focus to be on the button named `RLS & activity`.
    - Reload. The panel is still hidden.
    - Click `RLS & activity`. The panel is visible again, and focus is on `Hide side panel`.
    - Reload. The panel stays visible.
  - Test `forbidden mode stops counting while the panel is hidden` in `forbidden.spec.ts`, at 1440×900:
    - Log in as Victor and turn on `Try forbidden actions`.
    - `Add card` is visible.
    - Click `Hide side panel`. `Add card` has count 0.
    - Reopen the panel. `Add card` is visible again, because the mode is still on.

- [ ] **Step 2: Run to fail**

Run: `npx playwright test e2e/shell.spec.ts e2e/forbidden.spec.ts`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement**
  - In `AppLayout`:
    - `const [railHidden, setRailHidden] = useRailHidden()`.
    - Render `Rail` only when `wide && !railHidden`, and pass `onHide={() => setRailHidden(true)}`.
    - Pass `onOpenSidePanel` when `hasRail && (!wide || railHidden)`. On wide it calls `setRailHidden(false)`; on narrow it opens the drawer, as today.
  - Move focus after a toggle with refs, exactly as the e2e test requires. For example, a ref on the sign-bar button and a ref on the rail's hide button, focused in an effect keyed on `railHidden`.

- [ ] **Step 4: Run to pass**, then run the full suite, including `npx playwright test e2e/a11y.spec.ts e2e/responsive.spec.ts`.
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/demo/prefs.ts web/src/shell/Rail.tsx web/src/auth/AppLayout.tsx web/src/shell/SignBar.tsx web/e2e/shell.spec.ts web/e2e/forbidden.spec.ts
git commit -m "feat(web): closable side panel, remembered per browser"
```

### Task 3: Columns scroll on their own; Add card in the column menu

**Files:**
- Modify: `web/src/boards/BoardPage.tsx`, `web/src/boards/ColumnView.tsx`
- Test: `web/e2e/board.spec.ts` (additions)

**Interfaces:**
- No new exports.
- Layout contract:
  - The board scroller (`data-testid="board-scroller"`) has `items-stretch`. It scrolls only horizontally (`overflow-x-auto overflow-y-hidden`).
  - Each column `section` is `flex flex-col min-h-0 max-h-full`.
  - The header stays fixed.
  - The card list wrapper gets `data-testid="column-scroll"` and `overflow-y-auto min-h-0 flex-1`.
  - The bottom `Add card` button or form sits inside the scrolled area, after the list.

- [ ] **Step 1: Write the failing e2e tests** in `board.spec.ts`.
  - Test `a long column scrolls inside itself`, at 1280×720:
    - Sign up and create a board.
    - Add 15 cards to the first column through the UI or the existing helpers.
    - For the first column's `column-scroll`, expect `scrollHeight > clientHeight`.
    - The board scroller has `scrollHeight <= clientHeight + 1`.
    - `document.scrollingElement.scrollHeight <= innerHeight + 1`.
    - After `column-scroll.evaluate(el => el.scrollTop = el.scrollHeight)`, the 15th card and the column's `Add card` button are in the viewport (`toBeInViewport()`).
  - Test `column menu offers Add card`:
    - Open `Column menu` in the first region and choose `Add card`.
    - Expect the `Card title` textbox in that region to be focused and in the viewport.
    - Type `From menu` and press Enter.
    - The region contains a `card` with text `From menu`.
  - Test `a dragged card auto-scrolls a long column`, at 1280×720, with a column of 15 cards:
    - Drag the first card with `page.mouse` (down, move in steps) to 8px above the bottom edge of that column's `column-scroll`.
    - Hold for 600ms.
    - Expect `column-scroll.scrollTop > 0`.
    - Release.

- [ ] **Step 2: Run to fail**

Run: `npx playwright test e2e/board.spec.ts`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement** the layout contract.
  - Add `Add card` as the first item of `Column menu`, shown when `showAction(role, 'card.create')`. It sets `adding`, scrolls the form into view, and uses the `skipRestore` pattern so the input keeps focus.
  - The menu must render when only `Add card` is allowed. Today it renders only for rename or delete, so widen that condition.
  - Keep `DndContext`'s default `autoScroll` enabled. Tune `autoScroll={{ threshold: { x: 0.15, y: 0.15 } }}` only if the auto-scroll test needs it.

- [ ] **Step 4: Run to pass**, then run the full suite, including the a11y spec.
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/boards/BoardPage.tsx web/src/boards/ColumnView.tsx web/e2e/board.spec.ts
git commit -m "feat(web): per-column scrolling and Add card in the column menu"
```

### Task 4: Cards drop exactly where released (live reordering)

**Files:**
- Modify: `web/src/boards/moves.ts`, `web/src/boards/BoardPage.tsx`, `web/src/boards/ColumnView.tsx`, `web/src/boards/CardTile.tsx`
- Test: `web/src/boards/moves.test.ts`, `web/e2e/board.spec.ts`, `web/e2e/forbidden.spec.ts` (additions)

**Interfaces:**
- Produces, in `moves.ts` (pure):
  - `type Lists = Record<string, string[]>`: column id to ordered card ids.
  - `toLists(cards: Card[], columnIds: string[]): Lists`: every column id is present, sorted by position.
  - `moveOver(lists: Lists, activeId: string, over: { id: string; type: 'card' | 'column' }, below: boolean): Lists | null`. It moves `activeId` into the over-card's list at that card's index (+1 when `below`), or to the end of the over-column. It returns `null` when nothing changes.
  - `dropPlan(cards: Card[], lists: Lists, activeId: string): { columnId: string; position: number } | null`.
    - Find the column and index of `activeId` in `lists`.
    - The siblings are that list without `activeId`, mapped to their **current** `position` in `cards`. Skip ids missing from `cards`.
    - Return `{ columnId, position: positionForDrop(siblings, index) }`.
    - Return `null` when the column and the relative order are unchanged from `cards`.
- `CardTile`'s `useSortable` data stays `{ type: 'card', columnId }`.
- Columns become sortable in Task 5. In this task the column droppable keeps `data: { type: 'column' }`.

- [ ] **Step 1: Write the failing unit tests** in `moves.test.ts`.
  - Fixture: column `a` holds cards `a1` (pos 1), `a2` (2), `a3` (3). Column `b` holds `b1` (1). Column `c` is empty.
  - `moveOver within a column`:
    - `moveOver(lists, 'a1', { id: 'a3', type: 'card' }, false)` gives `a: ['a2','a1','a3']`.
    - With `below=true` it gives `['a2','a3','a1']`.
  - `moveOver across columns`: `moveOver(lists, 'a2', { id: 'b1', type: 'card' }, false)` gives `a: ['a1','a3']` and `b: ['a2','b1']`.
  - `moveOver onto an empty column`: `moveOver(lists, 'a1', { id: 'c', type: 'column' }, false)` gives `c: ['a1']`.
  - `moveOver returns null when unchanged`: `moveOver(lists, 'a1', { id: 'a1', type: 'card' }, false)` is `null`.
  - `dropPlan midpoint`:
    - After moving `a1` between `a2` and `a3`, the plan is `{ columnId: 'a', position: 2.5 }`.
    - `a2` dropped into `b` before `b1` gives `{ columnId: 'b', position: 0 }`.
    - `a1` into empty `c` gives `{ columnId: 'c', position: 1 }`.
  - `dropPlan unchanged`: `dropPlan(cards, toLists(cards, ['a','b','c']), 'a2')` is `null`.
  - `dropPlan uses current positions` (Review Focus 3):
    - The draft is built from old cards.
    - Then `cards` changes so that `a3.position = 10`.
    - Moving `a1` after `a2` yields `position` 6, the midpoint of 2 and 10.

- [ ] **Step 2: Run to fail**

Run: `npx vitest run src/boards/moves.test.ts`
Expected: FAIL, because the functions are missing.

- [ ] **Step 3: Implement the helpers.** Run the tests to pass.

- [ ] **Step 4: Write the failing e2e tests** in `board.spec.ts`. Drive them with `page.mouse` (down, steps, up) against card centres.
  - `a card dropped between two cards lands between them`:
    - Column 1 has cards `One`, `Two`, `Three`.
    - Drag `Three` to the vertical midpoint of the gap between `One` and `Two`.
    - The region's card texts are `['One','Three','Two']`.
    - After a reload they are the same.
  - `cards make room while dragging`:
    - Mid-drag of `Three` over `One`'s upper half, `One`'s bounding box `y` has increased by at least 20px compared with before the drag.
  - `a card dropped below the last card or into an empty column lands last` (Review Focus 1):
    - Drag into column 2 below its last card. The card is last.
    - Drag into an empty column 3. It is the only card there.
  - `keyboard reorders within a column`:
    - Focus `One`, press Space, ArrowDown, Space.
    - The order is `['Two','One','Three']`.
  - In `forbidden.spec.ts`, `a forbidden card drag snaps back and is explained` (Review Focus 2):
    - Log in as Victor with `Try forbidden actions` on.
    - Drag the first card of column 1 between two cards of column 2.
    - Last attempt shows the card-move outcome text, using the existing OUTCOME_TEXT.
    - Within 3s, both columns' card texts equal their pre-drag order.

- [ ] **Step 5: Run to fail**

Run: `npx playwright test e2e/board.spec.ts e2e/forbidden.spec.ts`
Expected: the new tests FAIL.

- [ ] **Step 6: Implement in `BoardPage`.**
  - Keep `draft: Lists | null` state. `onDragStart` sets it from `toLists(cards.data, columnIds)`.
  - `onDragOver` (active type `card`) calls `moveOver`. `below` is computed as today, by comparing the translated active rect centre with the over rect centre. Set the draft when the result is non-null.
  - `onDragEnd` calls `dropPlan(cards.data, draft, activeId)` and then `move.mutate` when it is non-null. It always clears the draft. `onDragCancel` clears the draft.
  - `ColumnView` receives its cards from the draft order while a draft exists, mapping ids to `cards.data`. Otherwise it uses `cardsInColumn`.
  - Remove the old ad-hoc index logic from `onDragEnd`.
  - Collision for card drags: prefer `pointerWithin` cards. Otherwise use the column under the pointer. Otherwise use `closestCorners`.

- [ ] **Step 7: Run to pass**, then run the full suite, including the a11y spec and `realtime.spec.ts`.
Expected: all PASS.

- [ ] **Step 8: Commit**

```bash
git add web/src/boards/moves.ts web/src/boards/moves.test.ts web/src/boards/BoardPage.tsx web/src/boards/ColumnView.tsx web/src/boards/CardTile.tsx web/e2e/board.spec.ts web/e2e/forbidden.spec.ts
git commit -m "feat(web): cards drop where released and the list makes room while dragging"
```

### Task 5: Reorder columns by drag and drop

**Files:**
- Modify: `web/src/boards/moves.ts`, `web/src/boards/api.ts`, `web/src/boards/BoardPage.tsx`, `web/src/boards/ColumnView.tsx`, `web/src/lib/activity.ts`
- Test: `web/src/boards/moves.test.ts`, `web/src/lib/activity.test.ts`, `web/e2e/board.spec.ts`, `web/e2e/forbidden.spec.ts` (additions)

**Interfaces:**
- Consumes: Task 4's drag handlers and `Lists`.
- Produces:
  - `planColumnMove(columns: Column[], activeId: string, overId: string): number | null`, pure, in `moves.ts`.
    - It applies `arrayMove` semantics: the active column takes the over column's index.
    - It returns `positionForDrop(siblingPositions, newIndex)`, where `siblingPositions` are the other columns' positions in order.
    - It returns `null` when the index does not change.
  - `moveColumn(columnId: string, position: number)` in `api.ts`. It updates `columns.position` with `expectRows`, like `moveCard`.
  - `useBoardMutations` adds `moveColumn`, a mutation with `meta: { action: 'column.edit', boardId }`.
    - Optimistic: patch the position in `['columns', boardId]` and sort.
    - Roll back on error. Invalidate on settle.
- `ColumnView` uses `useSortable({ id: column.id, data: { type: 'column' }, disabled: !showAction(role, 'column.edit') })` on the `section`. This replaces `useDroppable`.
  - The `section` element serves both as the card drop target and as the sortable column.
  - The drag activator (`setActivatorNodeRef`, plus `listeners` and `attributes`) is a dedicated handle button in the header named `Move column <name>`, with an authored grip SVG.
  - The handle is hidden when the action isn't shown.
- `BoardPage` wraps the columns in `SortableContext items={columnIds} strategy={horizontalListSortingStrategy}`.
  - Collision for column drags is `closestCenter`, restricted to containers with `data.current.type === 'column'`.
  - `onDragEnd` for a column calls `planColumnMove` and then `moveColumn.mutate`.
  - `DragOverlay` shows a column header ghost (name in the sign style) for column drags.
- `describeActivity`: `'columns.update'` returns `${actorName} updated column "${name}"`. One trigger action covers both renames and reorders, so the wording is neutral.

- [ ] **Step 1: Write the failing unit tests.**
  - `planColumnMove`, with columns `x` (1), `y` (2), `z` (3):
    - `('x','z')` gives 4 (x moves last, after 3).
    - `('z','x')` gives 0.
    - `('x','y')` gives 2.5.
    - `('y','y')` gives null.
  - `activity.test.ts`: `columns.update` with `details.name = 'Doing'` describes as `Alice updated column "Doing"`.

- [ ] **Step 2: Run to fail**

Run: `npx vitest run src/boards/moves.test.ts src/lib/activity.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement the helpers and the activity text.** Run the tests to pass.

- [ ] **Step 4: Write the failing e2e tests.**
  - `board.spec.ts`, `columns reorder by dragging the handle`:
    - Use a board with `To do`, `In progress`, `Done`.
    - Drag `Move column Done` with the mouse to the left of `To do`.
    - The region names in DOM order are `['Done','To do','In progress']`.
    - The same order holds after a reload.
  - `board.spec.ts`, `columns reorder from the keyboard`:
    - Focus `Move column To do`, then press Space, ArrowRight, Space.
    - The order is `['In progress','To do','Done']`.
  - `board.spec.ts`, `the column handle does not start card drags and a card drag does not move columns`:
    - After a card drag across columns, the column order is unchanged.
  - `forbidden.spec.ts`, `a forbidden column drag snaps back and is explained` (Review Focus 2):
    - Log in as Victor with forbidden mode on.
    - Drag `Move column Done` to the first place.
    - Last attempt shows an outcome for the column edit, using the existing OUTCOME_TEXT.
    - The order reverts within 3s.
  - Viewer without forbidden mode: `Move column` handles have count 0.

- [ ] **Step 5: Run to fail**

Run: `npx playwright test e2e/board.spec.ts e2e/forbidden.spec.ts`
Expected: the new tests FAIL.

- [ ] **Step 6: Implement** per Interfaces.
  - The keyboard sensor's `sortableKeyboardCoordinates` already handles both lists.
  - Keep `Space` as the only start key, so that Enter still opens cards.

- [ ] **Step 7: Run to pass**, then run the full suite, including the a11y spec in both themes. The handle must have a visible focus style.
Expected: all PASS.

- [ ] **Step 8: Commit**

```bash
git add web/src/boards/moves.ts web/src/boards/moves.test.ts web/src/boards/api.ts web/src/boards/BoardPage.tsx web/src/boards/ColumnView.tsx web/src/lib/activity.ts web/src/lib/activity.test.ts web/e2e/board.spec.ts web/e2e/forbidden.spec.ts
git commit -m "feat(web): reorder columns by drag and drop"
```

### Task 6: Full verification and visual check

**Files:**
- Modify: only what the checks require

- [ ] **Step 1: Full verification**

Run from `web/`:

```
npm run lint && npm run typecheck && npm run test:unit && npm run build && npm run test:integration && npm run test:e2e
```

Then, from the repo root:

```
supabase test db && node --test scripts/gen-rls-docs.test.mjs && node scripts/gen-rls-docs.mjs --check && git diff --exit-code main -- supabase/ web/src/lib/database.types.ts web/src/lib/policies.generated.json
```

The last command must show no diff in `supabase/` from this plan's commits. Compare with `git diff 548d2a9 -- supabase/`, which must be empty.

Also, `! grep -rn "SERVICE_ROLE\|service_role" web/src` prints nothing.

- [ ] **Step 2: Captures**

With your own `npm run dev` running, capture these into `.impeccable/review/`:
- `board-light-1440x900-plan7.png` and `board-dark-1440x900-plan7.png`: demo Bob, with a long column scrolled, the side panel visible.
- `board-dark-1440x900-plan7-hidden.png`: the same, with the side panel hidden.
- `public-light-1440x900.png`: the public board, logged out.

Stop the dev server only if you started it.

- [ ] **Step 3: Commit any fixes**

```bash
git commit -am "fix(web): issues found in plan 7 verification"
```

Commit only if Step 1 or Step 2 forced changes.
