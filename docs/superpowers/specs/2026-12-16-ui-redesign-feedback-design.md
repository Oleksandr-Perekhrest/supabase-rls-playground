# UI redesign part 1: owner feedback batch (design)

Status: approved by the owner on 2026-12-16. Builds on the approved spec
`2026-12-16-ui-redesign-shell-design.md` (Plan 6). The work happens on the same branch,
`ui-redesign-part-1`, before it is merged.

## Why

The owner reviewed the redesigned app by hand. They found navigation dead ends, a drag and drop
that does not feel like a Kanban board, and missing controls. The changes below make the board
behave the way people expect from Trello-like tools. They also remove the remaining
"edit the URL to get out" spots, and the RLS story stays intact.

## Goals

1. **Sign up has "Continue with GitHub".** It behaves exactly like the login page button,
   including the "GitHub login is not configured here" state.
2. **The public board page gets the dark sign bar.** The "K Team Kanban" mark links to `/`.
   - Logged-out visitors see a "Log in" link in the bar.
   - Signed-in visitors see their usual account menu.
   - There is no identity chip or switcher, because the page is not a team context.
3. **The "K Team Kanban" mark for demo users logs out and returns to `/`.**
   - Today it links to `/demo`, which just reopens the same board.
   - It becomes a button named "Log out and return to the start". Activating it signs the demo
     tab out and lands on `/`.
   - For regular users the mark still links to `/teams`.
4. **Cards drop exactly where they are released.**
   - While dragging, the cards in the column under the pointer move apart to show the insertion
     slot. This works within a column and across columns.
   - On release the card lands in that slot. Its position is the midpoint of its new neighbours,
     using the existing `positionForDrop`.
   - Empty columns and the space below the last card are valid targets.
   - The keyboard (Space, arrows, Space) follows the same rules.
5. **The side panel (rail: RLS panel and activity) can be closed.**
   - It is open by default.
   - A close button ("Hide side panel") sits at the top of the rail.
   - While the rail is hidden, the sign bar shows the existing "RLS & activity" / "Activity"
     button, which reopens it. On wide screens this button is now shown when the rail is hidden.
   - The choice is remembered per browser (localStorage).
   - Hiding the rail hides the "Try forbidden actions" toggle, so forbidden mode stops counting
     while hidden. This follows the existing rule that the mode only counts while its toggle is
     visible.
   - Below 1024px nothing changes: the strip and drawer stay as they are.
6. **Each column scrolls on its own.**
   - The column's height is bounded by the board area.
   - The card list scrolls inside the column, and the column header stays put.
   - The board area scrolls only horizontally.
   - During a drag, holding a card near the top or bottom edge of a column's list auto-scrolls
     that list. Near the left or right edge of the board, the board auto-scrolls.
7. **"Add card" is also in the column menu ("…").**
   - The bottom "Add card" stays.
   - The menu item opens the same inline form at the bottom of the column, scrolls it into view
     and focuses it.
   - The item is shown under the same rule as the bottom button (`card.create`).
8. **Columns can be reordered by drag and drop.**
   - The column header is the drag handle.
   - While dragging, the other columns move apart. On release the column takes the midpoint
     position.
   - The keyboard works too: focus the handle, then Space, arrows and Space.
   - Permission is `column.edit`. The existing `columns_update` policy lets owners and members
     reorder, and denies viewers and outsiders.
   - Under "Try forbidden actions" a viewer can drag a column, and the RLS panel explains the
     filtered or rejected result. This is the same behaviour as card moves today.

## Non-goals and anti-goals

- **No schema or policy change.** `columns.position` and `cards.position` already exist as
  floats, and the grants already allow updating them. A new migration would mean the design is
  wrong.
- **No reload-free demo logout.** The reload after a demo-tab sign-out is deliberate: a demo tab
  uses its own storage key fixed at client creation.
  - The occasional `ERR_CONNECTION_REFUSED` on logout happened because no dev server was
    listening on port 3000 at that moment. Background test runs had started and stopped their own
    server. It is not an app bug.
  - The fix is operational: keep a dev server running yourself, which Playwright then reuses.
  - The design records this so nobody "fixes" the reload.
- **No re-normalising of positions** in this batch, even though repeated midpoint inserts could
  eventually exhaust float precision. This is out of scope.
- **No change to the narrow-screen drawer or strip.**
- **Anti-goal: any drag that silently does nothing.** If RLS filters or rejects a move, the
  optimistic change must roll back and the panel must explain it, as card moves already do.

## Constraints

- Plan 6's global constraints still bind:
  - the keep-list of accessible names, `data-testid="card"` and the card inner-text rule
  - the owner-pinned palette
  - WCAG 2.2 AA
  - axe staying clean in both themes
  - the single `<main>` per page
  - no `service_role` in the client
- New controls need visible names. Suggested names: "Hide side panel", "Log out and return to the
  start", "Add card" (menu item), "Log in" (public sign bar), and a column drag handle named
  "Move column <name>".
- dnd-kit is already in use (core and sortable). Stay with it.

## Approaches

Card ordering:
1. **Chosen: the multi-container sortable pattern from dnd-kit.**
   - `onDragOver` moves the dragged card between column lists in a local draft order, so the
     lists visibly make room.
   - `onDragEnd` turns the final index into a midpoint position.
   - Collision detection prefers the card under the pointer, then the column.
   - This is the documented dnd-kit way and keeps one source of truth.
2. **Compute the slot only on drop, with no live shifting.** This is close to today's behaviour.
   Rejected: the owner explicitly asked for the list to move apart.

Column reordering:
1. **Chosen: one `SortableContext` over the columns with a horizontal strategy, inside the same
   `DndContext`.**
   - Drags are told apart by `data.type` (`card` vs `column`).
   - The column header acts as the handle (`setActivatorNodeRef`), so card drags inside the
     column are unaffected.
2. **A separate "Move left/right" menu.** Rejected as the primary path, because it isn't what was
   asked. It may be added as a keyboard-friendly extra if the handle proves awkward. That is the
   builder's call.

Rail hiding:
- **Chosen: a localStorage preference beside the existing `usePanelPinned` store.**
  It sits in the same external store, so every subscriber updates together.

## Left to the builder

- **Auto-scroll tuning.** dnd-kit's `autoScroll` handles nested scroll containers. Adjust its
  thresholds only if the e2e tests or a manual check show it misbehaving.
- **The exact placement and look of the rail's close button.** It must use the Plan 6 icon set
  and tokens.
- **How the public sign bar reuses `SignBar`.** Either use a `variant="public"` prop or a small
  sibling component. Reuse the pieces either way.
