# UI polish batch: deferred part-2b items, local dev script, owner's feedback

Date: 2026-12-21. Branch `ui-polish-batch` (from `origin/main` after PR #13). Comes before part 3
(polish + Vercel Web Interface Guidelines audit).

## Intent

The owner used the app after part 2b and wants a batch of small fixes so it feels right before the
part-3 audit: close the items deferred in `2026-12-17-card-dialog-and-rail-design.md` §7, ship the
one-command local start script, and apply five pieces of feedback.

## Goals

1. **Local start script.** Ship the owner's uncommitted `scripts/dev-stack.sh`, the `dev:local` npm
   script in `web/package.json` and the README paragraph as they are.
2. **Side panel closes the way it opens.** Opening uses the navy tab (28×72px, mid-height, chevron
   left, presence count) on the right edge. Closing becomes the same tab: same size, colour and
   vertical position, chevron pointing right, attached to the outer (left) edge of the open panel.
   Applies to the desktop rail (replaces the cross button) and the phone sheet (replaces the "Close"
   text button). Accessible name stays "Hide side panel"; focus return between the two tabs keeps
   working as today.
3. **Creating a card closes the dialog.** After Save in the New card dialog the dialog closes and the
   new card shows in its column. It no longer reopens as the edit dialog.
4. **Comment count on the card face.** A comment icon + number on each card tile when the card has
   at least one comment; nothing when zero. Kept live: a comment added/deleted by anyone (people or
   ghosts) updates the count. Also on the public board. Counts come through RLS like everything else
   (e.g. a PostgREST `comments(count)` embed on the cards query).
5. **Ghost actions last twice as long.** Double every range in `DELAYS_MS` in
   `supabase/functions/ghost-tick/index.ts`: move/attempt_move 6–10s, edit_title/attempt_edit/create
   8–14s, comment 12–20s.
6. **One user block in the sign bar.** Replace the identity chip, the "Switch demo user" menu and the
   "Account" menu with one trigger: initial square + name · role (role as today, by current team) +
   chevron. Its menu: switch to another demo user (demo sessions only, one item per other demo user),
   Edit display name, Show/Hide RLS panel (non-demo only, as today), Log out. The theme toggle stays
   a separate control. Narrow screens: the trigger shrinks to the initial square + chevron, full name
   stays in the accessible name.
7. **Comment times stay fresh.** Relative comment times ("NOW", "2 MIN") re-render on a ~30s timer
   while the dialog is open, like the activity feed.
8. **The side-panel tab never covers the board.** While the open tab is shown, the board scroller
   reserves right padding equal to the tab width.
9. **Back on a dirty edit dialog asks first.** Back (incl. Android's back gesture) on a card dialog
   with unsaved changes shows the same "Discard changes?" confirm as Close. Done by moving from
   `<BrowserRouter>` to a data router (`createBrowserRouter` + `RouterProvider`) and using
   `useBlocker` while the dialog is dirty. Opening a card still pushes `?card=` so Back on a clean
   dialog closes the card and links to cards behave as today.

## Non-goals

- The part-3 audit and any wider visual changes.
- New menu content beyond what the three merged header controls already offer.
- Changing which actions ghosts take or how often (still one action per minute).

## Constraints

- Strictly free tier; no new services.
- The ghost-tick function is invoked by pg_cron through pg_net with a 30s timeout
  (`20261214001300_cron.sql`). The longest doubled delay (20s) plus the action and heartbeats must
  stay under it; verify a comment action still completes end to end locally. The test-only
  `delay_ms` cap (10 000) need not change.
- The deployed edge function must be redeployed for goal 5 to reach prod.
- All suites stay green (unit, e2e, pgTAP); new behaviour gets tests. The real-Chrome Escape check
  from part 2b is still the owner's manual step.

## Approaches considered

- **Back on a dirty dialog (goal 9).** (a) Data router + `useBlocker`: Back keeps closing the card,
  dirty state is protected; costs a router migration in `App.tsx`. (b) Open cards with `replace`:
  trivial, but Back then leaves the board instead of closing the card. Owner picked (a).
- **Header (goal 6).** Merge into the existing `AccountMenu` (Radix menu) vs a new popover with
  richer layout. Going with the existing menu primitive; the owner asked for compact, not new content.
- **Comment count (goal 4).** Embed count in the cards query vs a separate counts query vs a
  denormalised column with a trigger. Builder's call; prefer the embed unless it breaks the existing
  card-query typing or realtime invalidation, and do not add a schema column without a reason.

## Left to the builder

Icon choice for the comment count, exact menu item order and wording, how the new card is
highlighted on arrival (the existing own-action result motion is fine), test layout.
