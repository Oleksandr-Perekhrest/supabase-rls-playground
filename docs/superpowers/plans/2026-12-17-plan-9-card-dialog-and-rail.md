# Plan 9: Card Dialog, Add-Card Tile, Side-Panel Tab and Presence in the Rail — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cards are created and edited in one full dialog. The dialog has a header with Close (it confirms first when there are unsaved changes) and Expand, and its comments sit in their own band. "+ Add card" is the last tile in each list. A right-edge tab reopens the side panel and shows who is on the board. Presence lives in the side panel, with icons.

**Architecture:**
- **Frontend only. No migration, no policy or grant changes.** `cards_insert` already accepts `description` and `assignee_id`.
- **The card dialog is driven by the URL:**
  - `?card=<id>` opens edit mode, as today;
  - `?new=<columnId>` opens the new create mode.
- **The dirty state comes from a pure helper.** Comments report their own dirty flag upwards.
- **Presence moves from React context into the per-board live store** (`web/src/live/store.ts`). This lets the rail and the edge tab read it, since both render outside `BoardLiveProvider`.

**Tech Stack:**
- React 19, TanStack Query 5, Tailwind v4 tokens, native `<dialog>` (`ui/Modal.tsx`)
- Vitest (node env), Playwright

**Spec:** `docs/superpowers/specs/2026-12-17-card-dialog-and-rail-design.md`. It builds on `DESIGN.md` and the part 2 spec `docs/superpowers/specs/2026-12-16-live-board-activity-design.md`.

## Global Constraints

- **Branch.** Work on `ui-redesign-part-2b`, which is based on `main` after PR #12.
- **Copy and style.** All code, UI text, comments and commits are in English. Code style: no semicolons, single quotes. Do not run `prettier --write` with the default config.
- **No schema, policy or grant changes.** `database.types.ts` and `policies.generated.json` stay byte-identical. No `service_role` in `web/src`.
- **Plan 6 keep-list still binds.** It is in `docs/superpowers/plans/2026-12-16-plan-6-ui-redesign-shell.md`, Global Constraints, the bullet "Keep these accessible names". There are two deliberate exceptions, from spec §5:
  - The label `Card title` and the button `Add` of the old inline composer go away.
  - The sign-bar buttons `RLS & activity` / `Activity` go away.
  - Every e2e test that used them moves to the new names below.
- **Accessible names, all exact:**
  - **Dialog header buttons:** `Close` (the only `Close` in the card dialog), and `Expand card` / `Restore card size`.
  - **Create mode:** the dialog is named `New card`; its header text is `New card in {Column}`; the submit button is `Create card`.
  - **Discard confirm:** the dialog is named `Discard changes?`, with the message `You have unsaved changes on this card.` and the buttons `Discard` and `Keep editing`.
  - **Add-card tile:** a button named `Add card`, the last `<li>` of each column's card list.
  - **Edge tab:** a button whose name is `Show side panel`, or `Show side panel, {n} others on this board` / `Show side panel, 1 other on this board` when the count is above zero.
  - **Rail presence:** a section with heading `On this board`, holding a `<ul aria-label="On this board">`.
  - **Comments:** the region stays `Comments`. Its heading text is `Comments · {n}`.
- **Palette and accessibility.**
  - Owner palette and Plan 6 tokens only. No raw hex, and no `red-*`, `green-*`, `gray-*` or `blue-*`.
  - Square corners.
  - WCAG 2.2 AA in both themes. axe (`web/e2e/a11y.spec.ts`) stays clean.
  - `prefers-reduced-motion` disables the expand transition.
- **Pure modules.** `web/src/cards/dirty.ts` and `web/src/live/presence.ts` must not import `lib/supabase.ts`, React or `demo/*`. Vitest runs in node.
- **Fixtures and commands.**
  - Demo board ids change at every reset, so never hard-code them. Use the helpers in `web/e2e/demo.ts` and `web/e2e/helpers.ts`.
  - Run web commands from `web/`. E2E needs the local stack: `supabase start`, `../scripts/functions-env.sh`, `../scripts/local-env.sh`.
- **Every task ends green on all of these:** `npm run lint && npm run typecheck && npm run test:unit` and the full `npm run test:e2e`.

## Review Focus

1. **Escape while the discard confirm is open.** It must close only the confirm, leave the card dialog open with its edits, and keep focus inside it. That is the same rule as the delete confirm, Plan 6 Review Focus. Task 2 pins this with an e2e test.
2. **Victor (viewer) in create mode with "Try forbidden actions" on.** The real insert is sent and rejected by RLS. The dialog stays open with its fields intact, the error shows, and Last attempt explains it. Closing then asks to discard. Task 4 pins this with an e2e test.
3. **The card is deleted by someone else while its dialog is open and dirty.** The existing "Card not found" view replaces the form and must not ask to discard: there is nothing left to save. Task 2 pins this with an e2e test that deletes through a second context.
4. **An expanded dialog on a 375 px phone.** It is full width, with no horizontal page scroll. Comments stack below the details instead of beside them. Task 1 pins this with an e2e test at 375×800.
5. **The edge tab on a narrow board.** It must not cover the column menu of the right-most visible column, or the board's horizontal scroll. Its count updates live when a second member joins. Task 6 pins this with e2e tests.

---

### Task 1: Dialog header with Close and Expand

**Files:**
- Create: `web/src/cards/DialogHeader.tsx`
- Modify: `web/src/cards/CardDialog.tsx`, `web/src/demo/prefs.ts`, `web/src/ui/icons.tsx`
- Test: `web/e2e/card.spec.ts`

**Interfaces:**
- **Produces, used by Tasks 2 to 4:**
  - `useCardExpanded(): [boolean, (on: boolean) => void]` in `demo/prefs.ts`. It is backed by `localStorage` key `card-expanded` (kebab-case, like `side-panel-hidden`), using the same `useSyncExternalStore` pattern as `useRailHidden`.
  - `DialogHeader({ title, expanded, onToggleExpand, onClose })` renders a sticky top bar inside the dialog:
    - the title on the left, in the sign voice, truncated;
    - two square icon buttons on the right: `Expand card` / `Restore card size`, then `Close`.
  - `Shell` in `CardDialog.tsx` takes `label` (the dialog's accessible name), a separate `title` (the header text), `expanded`, `onToggleExpand`, `details` and `comments` slots, and renders the header. In create mode `label` is `New card` and `title` is `New card in {Column}`, following the Column select.
    - Normal: `max-w-xl`.
    - Expanded: `w-[min(1100px,95vw)] max-w-none h-[90dvh]`, with a two-column grid from the `lg` breakpoint. The `details` slot (form and attachments) goes left. The `comments` slot goes right and scrolls on its own.
    - Below `lg` the slots stack.
    - The width transition is disabled under reduced motion.
    - `Modal`'s `center` variant already sets `max-w-lg` and BASE sets `transition-[opacity,translate]`: override with `!max-w-none` and one explicit transition list, so the Tailwind output order cannot decide the result.
    - Header icon buttons are at least 24×24 px (WCAG 2.2 target size).
  - `ExpandIcon` and `RestoreIcon` in `ui/icons.tsx`, in the existing icon style.
- **The footer `Close` button is removed** from `CardForm` and from the "Card not found" view. The header `Close` replaces it.

- [ ] **Step 1: Write the failing e2e tests** in `card.spec.ts`:

```ts
test('the card dialog header closes and expands, and the size is remembered', ...)
//  open 'Task one'; dialog has exactly one button 'Close'; click 'Expand card' → button now 'Restore card size'
//  and the dialog's bounding box width > 900 at 1440×900; close; reopen → still expanded; 'Restore card size' → width ≤ 640
test('an expanded dialog fits a phone', ...)
//  viewport 375×800, expanded: dialog width ≤ 375, document.scrollingElement.scrollWidth ≤ 375,
//  region 'Comments' top is below the 'Description' field (stacked)
```

- [ ] **Step 2: Run them**

Run: `npx playwright test e2e/card.spec.ts -g "header|phone"`
Expected: FAIL.

- [ ] **Step 3: Implement** the pref, the icons, `DialogHeader` and the `Shell` changes.

- [ ] **Step 4: Run the full suites**

Run: `npm run lint && npm run typecheck && npm run test:unit && npm run test:e2e`
Expected: PASS. The existing tests that click the dialog's `Close` still work.

- [ ] **Step 5: Commit**

```bash
git add web/src/cards web/src/demo/prefs.ts web/src/ui/icons.tsx web/e2e/card.spec.ts
git commit -m "feat(web): card dialog header with Close and Expand"
```

---

### Task 2: Ask before discarding unsaved changes

**Files:**
- Create: `web/src/cards/dirty.ts`, `web/src/cards/dirty.test.ts`
- Modify: `web/src/cards/CardDialog.tsx`, `web/src/cards/Comments.tsx`, `web/src/ui/ConfirmDialog.tsx`, `web/src/ui/Modal.tsx`
- Modify: `web/e2e/live.spec.ts` (line ~231: the edit test types into Title, so its `Close` now opens the confirm; click `Discard` after it)
- Test: `web/e2e/card.spec.ts`, `web/e2e/a11y.spec.ts`

**Interfaces:**
- **Produces:**

```ts
// dirty.ts
export type CardDraft = { title: string; description: string; assigneeId: string }   // '' = unassigned
export function isCardDirty(saved: CardDraft | null, draft: CardDraft): boolean
// saved === null means create mode: dirty when any of title.trim(), description.trim(), assigneeId is non-empty.
// Otherwise: dirty when title.trim() !== saved.title.trim(), description !== saved.description, or assigneeId !== saved.assigneeId.
```

- **`Comments` gets a prop** `onDirtyChange?: (dirty: boolean) => void`. Comments are dirty when the new-comment box has non-whitespace text, or when a comment is being edited and its draft differs from the saved body.
- **`ConfirmDialog` gets an optional prop** `cancelLabel?: string`, defaulting to today's label.
- **`saved` is a snapshot taken when the form mounts** (`useState(() => draftOf(card))`), never the live `card` from the Realtime-refreshed cache. Otherwise someone else's rename would make an untouched dialog look dirty.
- **`CardForm.close()`.** If `isCardDirty(...)` or the comments are dirty, it opens `ConfirmDialog` with:
  - `label="Discard changes?"`
  - `message="You have unsaved changes on this card."`
  - `confirmLabel="Discard"` and `cancelLabel="Keep editing"`

  Otherwise it closes. `Modal` already routes Escape and backdrop clicks to `onClose`, so all three paths (Close, Escape, backdrop) go through `close()`. A close after a successful save calls `onClose` directly, without the check.
- **`liveEdit.end()` runs on a clean close and on Discard**, never when the confirm merely opens.
- **`Modal` hardening.** If the native `close` event fires while the component is still rendered with `open` (e.g. Chrome closing a dialog on Escape without a cancelable `cancel`), call `onClose()` and then re-open with `el.showModal()` when still open. Otherwise a guarded close could leave React rendering a hidden dialog. Check this once by hand in desktop Chrome: type in Title, press Escape twice.

- [ ] **Step 1: Write the failing tests**

**`dirty.test.ts`:**
- Edit mode:
  - unchanged gives `false`;
  - a title with only trailing spaces added gives `false`;
  - a changed description gives `true`;
  - an assignee changed from `'u1'` to `''` gives `true`.
- Create mode (`saved === null`):
  - all fields empty gives `false`;
  - a whitespace-only title gives `false`;
  - a description `'x'` gives `true`;
  - an assignee `'u1'` gives `true`.

**`card.spec.ts`:**

```ts
test('closing with unsaved changes asks first', ...)
//  open card; fill Title 'Changed'; press Escape → dialog 'Discard changes?' visible;
//  press Escape → confirm gone, card dialog still open, Title still 'Changed', focus inside the card dialog;
//  click header 'Close' → confirm; 'Keep editing' → still open; 'Close' → 'Discard' → dialog gone, card title unchanged on the board
test('a typed comment also counts as unsaved', ...)   // fill 'Add a comment' → 'Close' → confirm appears
test('a clean dialog closes without asking', ...)     // open → 'Close' → no 'Discard changes?' dialog
test('a card deleted elsewhere while dirty closes without asking', ...)
//  second context (same team owner, via logIn) deletes the card while A has Title changed; A sees 'Card not found'; 'Close' closes at once
test('a remote rename does not make a clean dialog dirty', ...)
//  A opens the card untouched; B renames it; A's 'Close' closes without 'Discard changes?'
```

**`a11y.spec.ts`:** add an axe pass with the `Discard changes?` confirm open (light and dark).

- [ ] **Step 2: Run them**

Run: `npm run test:unit -- dirty && npx playwright test e2e/card.spec.ts -g "unsaved|asking"`
Expected: FAIL.

- [ ] **Step 3: Implement** `dirty.ts`, the `Comments` callback, `cancelLabel` and the close guard.

- [ ] **Step 4: Run the full suites**

Run: `npm run lint && npm run typecheck && npm run test:unit && npm run test:e2e`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/cards web/src/ui/ConfirmDialog.tsx web/e2e/card.spec.ts
git commit -m "feat(web): ask before discarding unsaved card changes"
```

---

### Task 3: Comments as their own band

**Files:**
- Modify: `web/src/cards/Comments.tsx`, `web/src/ui/icons.tsx` (add `UserIcon`, also used by Task 5)
- Test: `web/e2e/card.spec.ts`

**Interfaces:**
- **Consumes** `departureTime` from `web/src/boards/departures.ts` for the comment time. It is the same format as the feed.
- **Produces** `UserIcon(p: P)` in `ui/icons.tsx`: a simple head-and-shoulders outline.
- **Look.**
  - The `Comments` region is a band with the `bg-column` surface, a top `border-line` rule and `p-4`. In normal size the band bleeds to the dialog edges with negative margins.
  - The heading reads `Comments · {n}` in the sign label voice.
  - Each comment is a row:
    - `UserIcon`, then the author in the sign voice, then `<time dateTime={created_at}>` in muted text;
    - the body below, on a `bg-surface` card with a `border-line` border;
    - then the existing Edit and Delete buttons.
  - The comment box and the `Comment` button close the band.
  - Expanded: the band fills the right column. The list scrolls, and the comment box stays pinned at the bottom.
  - The live `typing…` line stays above the list.

- [ ] **Step 1: Write the failing e2e test**

```ts
test('comments are a separate, counted band', ...)
//  add comment 'Looks good'; region 'Comments' contains heading text 'Comments · 1';
//  the comment row has a <time> with a dateTime attribute; the region's computed background differs from the dialog's
```

- [ ] **Step 2: Run it**

Run: `npx playwright test e2e/card.spec.ts -g "band"`
Expected: FAIL.

- [ ] **Step 3: Implement** the band, the rows and the icon.

- [ ] **Step 4: Run the full suites**

Run: `npm run lint && npm run typecheck && npm run test:unit && npm run test:e2e`
Expected: PASS, with axe clean in both themes on the open card dialog (`a11y.spec.ts` already opens it).

- [ ] **Step 5: Commit**

```bash
git add web/src/cards/Comments.tsx web/src/ui/icons.tsx web/e2e/card.spec.ts
git commit -m "feat(web): comments get their own band with author, time and count"
```

---

### Task 4: Create cards in the full dialog; Add card becomes the last tile

**Files:**
- Modify: `web/src/boards/api.ts` (`createCard`), `web/src/boards/ColumnView.tsx`, `web/src/boards/BoardPage.tsx`, `web/src/cards/CardDialog.tsx`
- Modify the e2e tests that used the inline composer (`Card title` / `Add`):
  - `a11y.spec.ts`
  - `auth.spec.ts`
  - `attachments.spec.ts`
  - `card.spec.ts`
  - `board.spec.ts`
  - `forbidden.spec.ts`
  - `realtime.spec.ts`
  - `public-board.spec.ts`
  - `live.spec.ts`
- Modify: `web/src/ui/icons.tsx` (add `PlusIcon`), `web/src/live/LiveSkeleton.tsx` (render an `<li>` when inside a list)
- Create: `web/e2e/cards.ts` (the shared `addCard` helper)

**Interfaces:**
- **`createCard`'s new signature:** `createCard(boardId: string, columnId: string, fields: { title: string; description: string; assigneeId: string | null }): Promise<{ id: string }[]>`. It keeps the position logic and the `expectRows` result.
- **Opening create mode.** `BoardView` passes `onAddCard(columnId)` to `ColumnView`, which calls `setSearchParams({ new: columnId })`. When `searchParams.get('new')` is set and no `card` param is, it renders `<CardDialog board={board} createIn={columnId} onClose={...} onCreated={(id) => setSearchParams({ card: id }, { replace: true })} />`.
- **`CardDialog`'s new props:** `cardId?: string`, `createIn?: string` and `onCreated?: (id: string) => void`. Exactly one of `cardId` and `createIn` is set.
- **Create mode (`CreateForm` in `CardDialog.tsx`):**
  - The dialog is named `New card`, with the header `New card in {Column}`.
  - Fields: `Title` (required), `Description`, `Assignee`, and `Column`, preselected to `createIn` and changeable.
  - The submit button is `Create card`.
  - It uses the `card.create` mutation meta, as the old composer did, so Last attempt keeps working.
  - It runs `useLiveAction('card.add')`: `start({ columnId })` on mount and when the column changes, `end()` on close and on success.
  - On success, in this order: `markOwn(boardId, id)` → `await qc.invalidateQueries({ queryKey: ['cards', boardId] })` → `liveAdd.end()` → `onCreated(id)`. Awaiting the refetch first keeps the edit dialog from mounting "Card not found" for a frame.
  - There are no attachments or comments in create mode.
  - The dirty guard (Task 2) uses `saved = null`.
  - An unknown `createIn` column renders the existing not-found view with the text `This column does not exist, or you do not have access.`
  - `?new=` for a role without `card.create` (and forbidden mode off) is ignored: no dialog opens. With forbidden mode on it opens, so the real insert can be rejected.
  - The `card.add` signal is a no-op until the channel is SUBSCRIBED, so a deep link or a reload straight into `?new=` sends no skeleton until the next start. Accepted.
- **`ColumnView`.**
  - The inline composer (form, `titleRef`, `adding` state, the `card.add` live action) is removed.
  - The column menu's `Add card` item calls `onAddCard(column.id)`. Remove its `skipRestore.current = true` so focus returns to the menu trigger when the dialog closes.
  - After the cards, inside the same `<ul>`, it renders `<li><button type="button" …>Add card</button></li>`. The tile has a dashed `border-line` border, a `+` icon and muted text; the border strengthens on hover and focus. It renders only when `showAction(role, 'card.create')`, and it is not a sortable item.
  - "No cards yet" stays above the tile when the column is empty.
  - The live `LiveSkeleton` rows for others' `addingCards` sit just above the tile, each as an `<li>` (a `<div>` directly in a `<ul>` fails axe's `list` rule). Add an axe pass in `a11y.spec.ts` while a skeleton is visible, and one with the `New card` dialog open.
- **The shared helper in `web/e2e/cards.ts`:**

```ts
export async function addCard(page: Page, column: string, title: string, extra?: { description?: string; assignee?: string }): Promise<void>
//  region(column) → button 'Add card' (the tile) → dialog 'New card' → Title, optional Description/Assignee → 'Create card'
//  → the dialog switches to the new card (dialog named title) → its header 'Close' → the card button is visible in the region
```

  Replace the local `addCard` copies and the inline `Card title`/`Add` uses in the e2e files listed above with this helper, or with direct dialog steps where a test checks the composer itself.

- [ ] **Step 1: Write the failing e2e tests** in `card.spec.ts`:

```ts
test('Add card is the last tile and opens the full form', ...)
//  region 'To do': the last listitem contains button 'Add card'; click → dialog 'New card' with header text 'New card in To do';
//  fill Title 'Full card', Description 'All at once', Assignee = owner; 'Create card' → dialog renamed 'Full card' showing
//  Attachments and Comments; Close; reopen → Description 'All at once', assignee set
test('the column menu Add card opens the same form', ...)
```

  Review Focus 2 is covered by migrating `forbidden.spec.ts`'s existing viewer-insert test (lines ~105–117) rather than adding a second flow. After the rejected insert, assert the dialog is still open with its Title, then click `Close` → `Discard`, and only then use the `Account` menu: the page behind a modal is inert.

  Update the `live.spec.ts` skeleton test so A opens the create dialog. B then sees `live-skeleton` until A creates or closes the dialog.

- [ ] **Step 2: Run them**

Run: `npx playwright test e2e/card.spec.ts e2e/live.spec.ts`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement** the API change, create mode, the tile and the helper. Then migrate the e2e files.

- [ ] **Step 4: Check that no old name remains**

Run: `grep -rn "Card title\|name: 'Add', exact" e2e src` (from `web/`)
Expected: no matches, except Plan 6's `Add` button in the add-column form. Check that match by reading it: `BoardPage`'s column form still uses `Add`, and that is fine.

- [ ] **Step 5: Run the full suites**

Run: `npm run lint && npm run typecheck && npm run test:unit && npm run test:e2e`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add web/src web/e2e
git commit -m "feat(web): create cards in the full dialog; Add card is the last tile in each list"
```

---

### Task 5: Presence in the side panel with user and ghost icons

**Files:**
- Modify: `web/src/live/store.ts`, `web/src/live/BoardLiveProvider.tsx`, `web/src/live/presence.ts`, `web/src/live/presence.test.ts`, `web/src/live/PresenceRow.tsx`, `web/src/shell/Rail.tsx`, `web/src/boards/BoardPage.tsx` (remove the header `PresenceRow`), `web/src/public/PublicBoardPage.tsx`, `web/src/ui/icons.tsx` (`GhostIcon`)
- Create: `web/src/live/PresenceList.tsx`
- Test: `web/e2e/live.spec.ts`, `web/e2e/public-board.spec.ts`

**Interfaces:**
- **Store.**
  - `liveStore(boardId)` gains `getPresence(): Record<string, unknown>`, `setPresence(p: Record<string, unknown>): void` and the same `subscribe`.
  - Add `usePresenceState(boardId: string | null): Record<string, unknown>`, using `useSyncExternalStore`.
  - `BoardLiveProvider` writes presence to the store on `sync` and clears it on unmount. It removes `usePresence` and its context field.
- **`presence.ts` additions:**

```ts
export const MAX_PRESENCE_ROWS = 8
export function othersCount(state: Record<string, unknown>, ghosts: string[], me: Me): number
// distinct valid userIds other than me.userId, plus ghosts.length
```

  `presenceAvatars` takes a `max` parameter (default `MAX_AVATARS`), so the rail can pass `MAX_PRESENCE_ROWS`.
- **`PresenceList({ boardId })`** is the rail section:
  - `<section aria-labelledby=…>` with heading `On this board` (`RAIL_HEADING` style);
  - `<ul aria-label="On this board">` with one `<li>` per avatar;
  - each `<li>` has `aria-label={label(a)}` using the same label function as `PresenceRow` (`You`, `Name ×2`, `Dan (ghost)`, `Name`), because `listitem` is not named from its content and the tests locate rows by name;
  - each row shows an icon (`UserIcon`, or `GhostIcon` for ghosts) and a visible label:
    - `You`, for yourself;
    - `{name} ×{count}`, for the same account in several browsers;
    - `{name}` plus a muted `ghost` word, for a ghost;
    - `{name}`, otherwise;
  - then `and {more} more` as plain text when needed;
  - it renders nothing when there are no rows.
- **`Rail`** renders `PresenceList` between `RlsPanel` and `ActivityFeed` when `boardId` is set.
- **`PresenceRow`** stays only on `PublicBoardPage`. Its chips show `UserIcon` or `GhostIcon` instead of initials, and its names, tooltips and `aria-label`s stay. `BoardPage` no longer renders it.
- **`GhostIcon`** in `ui/icons.tsx`: a simple ghost outline with a wavy hem, in the same stroke style.

- [ ] **Step 1: Write the failing tests**

**`presence.test.ts`:** `presenceAvatars(..., 8)` with 10 users gives 8 shown and `more === 2`. `othersCount`:
- excludes my own userId, even from another clientId;
- counts each other user once;
- adds the ghosts;
- ignores invalid entries.

**`live.spec.ts`:**
- Update the presence tests to find `list 'On this board'` inside `complementary 'Activity'`'s parent rail. Use `page.getByRole('list', { name: 'On this board' })` and assert it is not inside the board `main`.
- Add assertions: the demo board list rows contain `Dan` with `ghost`, and the header has no `On this board` list.

**`public-board.spec.ts`:** the anonymous ghost test still finds `list 'On this board'` in the header, with `Dan (ghost)`. Move the keyboard-tooltip assertions now in `live.spec.ts` (~lines 271–278) here, since the tooltip chips exist only on the public page.

- [ ] **Step 2: Run them**

Run: `npm run test:unit -- presence && npx playwright test e2e/live.spec.ts e2e/public-board.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** the store, `PresenceList`, the icons, and the `Rail` and `PresenceRow` changes.

- [ ] **Step 4: Run the full suites**

Run: `npm run lint && npm run typecheck && npm run test:unit && npm run test:e2e`
Expected: PASS, with axe clean.

- [ ] **Step 5: Commit**

```bash
git add web/src web/e2e
git commit -m "feat(web): who is on the board moves into the side panel, with user and ghost icons"
```

---

### Task 6: Right-edge tab to reopen the side panel, with a presence count

**Files:**
- Create: `web/src/shell/SidePanelTab.tsx`
- Modify: `web/src/auth/AppLayout.tsx`, `web/src/shell/SignBar.tsx` (remove `onOpenSidePanel`, `sidePanelRef` and the button), `web/src/ui/icons.tsx` (`ChevronLeftIcon`)
- Modify: `web/src/live/useBoardGhosts.ts` (accept `string | null`, `enabled: boardId !== null`)
- Modify tests: `web/e2e/shell.spec.ts`, `web/e2e/a11y.spec.ts`, `web/e2e/responsive.spec.ts`, `web/e2e/forbidden.spec.ts` (lines ~191 and ~255; demo boards have ghosts, so always match `/^Show side panel/`)
- Test: `web/e2e/shell.spec.ts`, `web/e2e/live.spec.ts`

**Interfaces:**
- **Consumes** `usePresenceState`, `useBoardGhosts`, `othersCount` and `useLiveMe`.
- **`SidePanelTab({ boardId, onOpen, tabRef })`:**
  - a `<button>` fixed to the right edge (`fixed right-0 top-1/2 -translate-y-1/2 z-30`), about 28×72 px;
  - `bg-signbar text-signbar-ink`, with a `ChevronLeftIcon`;
  - when `boardId` is set and the count is above 0, a small badge with the count. Use `bg-accent text-on-accent` (the pair already used for column counts, AA in both themes), not `bg-live`, which is borderline in light;
  - its accessible name follows Global Constraints, and `title` has the same text.
- **`AppLayout`.** It renders `SidePanelTab` when `hasRail && (!wide || railHidden)`:
  - on wide screens, `onOpen` reopens the rail (`toggleRail(false)`);
  - on narrow screens, it opens the drawer.

  Hiding the rail moves focus to the tab. Reopening it moves focus to the rail's `Hide side panel`, with the same `focusAfterToggle` logic, now targeting `tabRef`. The `SignBar` call loses its side-panel props, and `SignBar`'s now unused `panel` prop is removed.
- **Narrow screens.** The tab sits above the bottom area, so it covers neither the board's horizontal scroll bar nor the `RlsStrip`. Keep it vertically centred in the viewport, below the sign bar.

- [ ] **Step 1: Write the failing tests**

**`shell.spec.ts`:** replace the `RLS & activity` steps (lines ~108–116) with the tab:
- hide the rail, and the focus is on button `/^Show side panel/`;
- click it, and the rail shows with the focus on `Hide side panel`;
- the sign bar has no `RLS & activity` button.

**`responsive.spec.ts` and `a11y.spec.ts`:** open the drawer with `/^Show side panel/`.

**`live.spec.ts`:**

```ts
test('the side-panel tab counts the others on the board', ...)
//  member B signs up and joins but does NOT open the board yet (a variant of twoWindows);
//  A hides the rail; tab name is exactly 'Show side panel'; B opens the board → A's tab name becomes
//  'Show side panel, 1 other on this board' within 10 s
test('the tab does not cover the last column menu on a phone', ...)
//  375×800 board: the tab's box does not intersect the visible 'Column menu' button of the first column,
//  nor the bottom 24 px of the board scroller
```

- [ ] **Step 2: Run them**

Run: `npx playwright test e2e/shell.spec.ts e2e/responsive.spec.ts e2e/live.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** `SidePanelTab`, the `AppLayout` and `SignBar` changes, and the icon.

- [ ] **Step 4: Check the old names are gone**

Run: `grep -rn "RLS & activity\|onOpenSidePanel\|sidePanelRef" src e2e` (from `web/`)
Expected: only `RailDrawer`'s visible heading text `RLS & activity`, which is a heading, not a button. Keep it.

- [ ] **Step 5: Run the full suites**

Run: `npm run lint && npm run typecheck && npm run test:unit && npm run test:e2e`
Expected: PASS, with axe clean in both themes.

- [ ] **Step 6: Commit**

```bash
git add web/src web/e2e
git commit -m "feat(web): a right-edge tab reopens the side panel and counts who is on the board"
```
