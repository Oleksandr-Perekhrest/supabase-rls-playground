# Card dialog, add-card tile, side-panel tab and presence in the rail

Date: 2026-12-17. A follow-up to part 2 (PR #12), with the owner's feedback after using it. Branch
`ui-redesign-part-2b`, stacked on `ui-redesign-part-2`. Visual system: [`DESIGN.md`](../../../DESIGN.md).

## 1. Intent

The owner used the live board and found five rough spots:

1. Creating a card has an extra step. You type a title in a small inline field, and only after that can
   you open the card to fill in the rest.
2. The "Add card" button sits under the list, detached from the cards.
3. The card dialog has no header: no title, no close control, no way to see more at once. The comments
   read as a continuation of the form, not as their own block.
4. When the side panel is closed, it is reopened from a button in the sign bar. That button gets lost
   there, and nothing says what it does.
5. The "who is on the board" avatars (part 2) sit in the board header as letter chips. The owner
   wants them in the side panel, with icons instead of letters.

## 2. Decisions

The owner made these decisions:

- **Card creation: one full form (option A).** Adding a card opens the card dialog in a create mode.
  It has every field the edit dialog has: title (required), description, assignee, and the column,
  preselected. The other options were rejected: B (title first, then the dialog opens) and C (quick
  add, one card after another).
- **Add card becomes the last item in the card list.** It is a dashed, skeleton-style tile with a "+"
  and the label. It scrolls with the cards.
- **The card dialog gets a header** with two buttons:
  - **Close.** If the form has unsaved changes, it asks for confirmation first.
  - **Expand.** It makes the dialog larger.
- **The comments block is set apart** from the form.
- **The sign-bar side-panel button goes.** It is replaced by an unobtrusive tab fixed to the right
  edge, centred vertically.
- **The tab shows a count** of the people on the board.
- **Presence moves into the side panel.** People get a user icon and ghosts a ghost icon, instead of
  letters.

## 3. Design

### 3.1 Card dialog

**Header bar.** It is sticky at the top of the dialog and uses the sign voice.

- **Left side:** the card title. In create mode it says "New card in {Column}".
- **Right side:** two icon buttons.
  - **Expand.** Accessible name "Expand card", or "Restore card size" when expanded. It toggles the
    size. The choice is remembered per browser in `localStorage`, my call.
  - **Close.** Accessible name **`Close`**, the same name the old footer button had (Plan 6
    keep-list). The footer Close button is removed, so there is exactly one `Close`.
- **Size.**
  - Normal: today's `max-w-xl`, one column.
  - Expanded: about `min(1100px, 95vw)` wide and `90dvh` tall, in two columns. Details and
    attachments are on the left. Comments are on the right, scrolling on their own, with the comment
    box pinned at the bottom of that column.

**Unsaved changes.** The form is dirty when any of these is true:

- title, description or assignee differ from the card's saved values;
- in create mode, any field is non-empty;
- the comment box has text;
- a comment is being edited and its text changed.

Every way of closing asks first while the form is dirty: Close, Escape and a backdrop click.

- The question is a `ConfirmDialog` labelled "Discard changes?", with the message "You have unsaved
  changes on this card." and the buttons "Discard" and "Keep editing".
- Escape inside the confirm closes only the confirm, as with the delete confirm.
- Closing after a successful save or create never asks.

**Comments block.**

- **Normal size.** The comments are a separate band below the form:
  - the `column` surface colour, full width, with a top rule;
  - a heading "Comments · N";
  - each comment as a row with a user icon, the author, the time (departures format: HH:MM today,
    otherwise a date), and the body;
  - the comment box at the end of the band.
- **Expanded.** The same block forms the right-hand column.
- Region name stays **`Comments`**. Labels `Add a comment` and `Edit comment`, and buttons `Comment`,
  `Edit`, `Delete` and `Save comment` all stay.

**Create mode.**

- It opens from the add-card tile and from the column menu's `Add card` item.
- Fields: `Title` (required), `Description`, `Assignee` and `Column`, with the clicked column
  preselected.
- The submit button is **"Create card"**.
- On success, the dialog switches to the new card in edit mode, so attachments and comments can be
  added at once (my call: no dead end). Attachments and comments are hidden until the card exists.
- The dialog name is "New card".
- The `card.add` live signal runs while the create dialog is open (part 2 behaviour, so others still
  see the skeleton).
- Permission: shown only when `showAction(role, 'card.create')`, as today.
- With "Try forbidden actions" on, Victor still sends the real insert, and RLS rejects it as today.

### 3.2 Add-card tile

- It is the last `<li>` of each column's card list. It is a button named **`Add card`**, with a
  dashed `line` border, a "+" icon and the label in the muted colour. Hover and focus strengthen the
  border.
- It is not a drag target and not a sortable item.
- The separate "Add card" button under the list is removed. "No cards yet" stays above the tile in an
  empty column.

### 3.3 Side-panel tab

**Where it appears.** The tab shows whenever a rail exists for the page but is hidden, on every width:

- on wide screens, when the rail is hidden;
- on narrow screens, where it opens the drawer.

**Look.** It is fixed to the right edge, centred vertically, about 28 × 72 px, in the sign-bar navy
with a "‹" chevron. It is unobtrusive: it does not cover the board's horizontal scroll bar, and it
sits above content. Its accessible name is "Show side panel", and a tooltip says the same.

**Count.** On board pages a small badge on the tab shows how many others are on the board now:
people other than you, plus the ghosts.

- The accessible name includes the count: "Show side panel, 3 others on this board".
- The badge is hidden at zero.

**Presence store.** The tab renders outside the board's live provider, so presence goes into the
per-board live store from part 2, which already serves the rail's LIVE rows.

**What is removed.** The sign-bar button (`RLS & activity` / `Activity`) and its props in `SignBar`
and `AppLayout`. Focus returns to the tab when the panel is hidden.

### 3.4 Presence in the side panel

Revised by the owner after using it: one line instead of a list of rows.

- A rail section between the RLS panel and Departures: the label "On board:" and, on the same line, one
  icon per entry. A person gets a user icon, a ghost a ghost icon (dashed border), yourself a `live`
  border.
- The name shows in a tooltip on hover and on keyboard focus: "You", "Alice", "Alice ×2" (one account in
  several browsers), "Dan (ghost)".
- When not every icon fits on the line, the icons that fit stay and a "…" button follows. Pressing it
  wraps all icons onto the next lines, and the button turns into a "show fewer" chevron
  (`aria-expanded`).
- The list keeps the accessible name **`On this board`**; each item is named by its tooltip text.
- On the public board (signed out, no rail), the compact header row stays, with the same icon chips.
- The letter-chip `PresenceRow` and its tooltip are removed from the board header.

### 3.5 Escape

The dialogs own Escape: the topmost dialog handles the keydown and cancels its default. Chrome skips
the `cancel` event on a repeated close request with no user activation in between and closes the
dialog outright, which bypassed the unsaved-changes guard on the third Escape (found by the owner in
real Chrome).

## 4. Approaches considered

For creation, the owner chose A over B and C (section 2).

For the dialog size I considered three ways and chose the first:

- **Expand to a large dialog (chosen).** It is the smallest change and keeps the `<dialog>` and
  focus rules from Plans 6–7.
- **A full-page card route.** Rejected: it changes navigation, and the board context disappears.
- **A side sheet.** Rejected: it clashes with the rail on the right.

## 5. Constraints

- **Plan 6 keep-list.** It still binds. The names above are reused on purpose: `Close`, `Add card`,
  `Comments`, `Title`, `Description`, `Assignee`, `Column`, `Comment`, `Add a comment`.
  - The labels `Card title` and the button `Add`, which belonged to the old inline composer, go away.
    The e2e helpers that used them switch to the dialog.
- **Palette and accessibility.** Owner palette and tokens only. WCAG 2.2 AA in both themes, axe
  clean. Reduced motion disables the expand transition.
- **No new database rules.** No schema or policy changes: inserting a card with a description and
  an assignee is already allowed by `cards_insert`.

## 6. Left to the builder

- Icon drawings: user, ghost, expand/restore, chevron and plus. Keep them in the `ui/icons.tsx`
  style.
- The exact tab offsets, and the expanded dialog's breakpoints, within DESIGN.md.
- How the dirty state is gathered from the form, the comments and the comment edit. A small hook,
  or state lifted to `CardForm`, are both fine.

## 7. Known issues, deferred to part 3

Found in the review of the Plan 9 build (PR #13), left open on purpose:

- **Comment times go stale.** A comment's time is worked out only on render, so a fresh comment
  reads "NOW" for as long as the dialog stays open untouched. Re-render on a timer (about 30s, like
  the activity feed) or show an absolute time.
  **Fixed in Plan 10** (`useNow` re-renders comment times while the dialog is open). See [Plan 10](../plans/2026-12-21-plan-10-ui-polish-batch.md).
- **The side-panel tab covers the board's right edge.** The fixed 28px tab (mid-height, `z-30`) can
  cover the right edge of a column when the board is scrolled under it: part of a card or the Add
  card tile, or a column's scrollbar. The tests only cover the last column's menu and the board's
  bottom scrollbar. Reserve right padding on the board scroller while the tab is shown.
  **Fixed in Plan 10** (the board scroller reserves right padding, `pr-7`, while the tab is shown;
  commit 6e1fcc2). See [Plan 10](../plans/2026-12-21-plan-10-ui-polish-batch.md).
- **Back closes a dirty edit dialog without asking.** Opening a card pushes `?card=` onto the
  history, so Back (or Android's back gesture) unmounts the edit dialog with no "Discard changes?".
  This predates part 2b. The New card dialog avoids it by replacing the history entry. Options:
  block the navigation while dirty (react-router `useBlocker`, which needs a data router), or open
  cards with `replace` too. Either changes how links to cards behave, so it needs the owner's call.
  **Fixed in Plan 10** ("Back on a dirty card dialog asks before discarding"): the router is a data
  router and `useBlocker` asks before Back discards a dirty edit or New card dialog. See [Plan 10](../plans/2026-12-21-plan-10-ui-polish-batch.md).
- **Escape in real Chrome.** The fix (dialogs own Escape) could not be reproduced under Playwright,
  whose input never triggers Chrome's repeated-close behaviour. The owner checks it by hand.
