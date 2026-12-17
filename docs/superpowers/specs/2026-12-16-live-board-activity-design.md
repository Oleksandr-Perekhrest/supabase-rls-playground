# UI redesign part 2: live board activity (people and ghosts)

Date: 2026-12-16. Part 2 of the 3-part UI effort in
[`2026-12-16-ui-redesign-shell-design.md`](2026-12-16-ui-redesign-shell-design.md) (part 1 merged in PR #11).
Product context: [`PRODUCT.md`](../../../PRODUCT.md). Visual system: [`DESIGN.md`](../../../DESIGN.md).

## 1. Intent

Part 1 made the app readable. Ghost activity is still invisible, though: a change just shows up on
the board with no sign of who did it or that they were working on it. A visitor sees a database
that changes now and then, not a team at work. The owner wants the board to feel occupied:

- **Anyone acting on a board is visible to everyone else on that board while they act.** That means
  real people in other browsers, the same person in another tab, and the ghosts. When someone
  starts adding a card, other windows show a card skeleton in that column. When someone types a
  comment, the card shows "typing a comment". The same goes for the other board actions (section 4).
- **Ghosts use exactly the same visual language.** A ghost announces what it is about to do, does
  it a few seconds later, and the result lands.
- **Results land with small animations** so the eye catches what changed.
- **Presence**: the board header shows who is on the board right now.
- **Faster ghosts**: the tick runs every minute instead of every 3 minutes.

For the portfolio this does two jobs. It makes the demo feel alive for recruiters, and it adds a
real RLS exhibit for developers: Realtime Authorization, which is RLS policies on
`realtime.messages` deciding who may listen to and speak on a board's channel.

## 2. Goals, non-goals, anti-goals

**Goals**
- Live "someone is doing X" signals for every board action listed in section 4, across tabs,
  browsers and users, on every board (team boards and public boards, not only the demo).
- Ghosts announce, wait, act, and the result lands, using the same signals.
- Presence avatars in the board header.
- Ghost tick every minute, with no overlap with the daily reset.
- Board channels become private and are authorized by RLS, with pgTAP tests.

**Non-goals**
- Mirroring the pointer or the dragged card's position in real time (the owner chose the tag plus an
  animated result).
- Streaming the text someone is typing. Only "typing…" is shown, never the draft.
- Cursors, selections or any collaborative-editing model. No conflict resolution beyond what exists.
- New product features (notifications, mentions, labels).
- Part 3 (polish and the Vercel guidelines audit).

**Anti-goals** (failures even if it technically works)
- A signal leaking to someone who cannot see the board. This includes card titles in signal
  payloads reaching an outsider, and anonymous visitors hearing private boards.
- Ghosts bypassing RLS for anything, signals included. Ghosts act as their own users (spec
  2026-12-14 line 41).
- Stuck indicators: a "typing…" or skeleton that stays after the person left, closed the tab or lost
  the network.
- Motion that ignores `prefers-reduced-motion`, or animation that delays the actual data.
- Busting the free tier (section 8).

## 3. Approaches considered

1. **Broadcast for actions, Presence for "who is here"** (chosen by the owner). Each board has one
   private channel.
   - An actor sends `start`, a `heartbeat` every 3 s while the action continues, and `end`.
   - Receivers drop a signal when its `end` arrives, or after 8 s without a heartbeat.
   - Ghosts send the same messages through Realtime's server-side broadcast (HTTP) while signed in as
     themselves, so they need no long-lived connection and RLS applies to them too.
   - Presence carries only who is on the board.
2. **Presence for actions too.** Each tab's current action lives in its presence state and clears
   automatically when the tab closes. Rejected: ghosts would have to hold a WebSocket open from the
   Edge Function for the whole action, which gives two mechanisms and a more fragile server side.
3. **An "active actions" table delivered through the existing Postgres Changes subscription.**
   Rejected: every announcement and heartbeat becomes a database write, which is wrong for
   ephemeral state and expensive on the free tier.

## 4. What people see

### 4.1 Signals per action

"Actor" below is the label from section 4.6: "You · other tab", "{Name}", "{Name} (another
visitor)", or the ghost's name.

| Action | When the signal starts / ends | What other windows show |
|---|---|---|
| Add card | starts when the Add card composer opens in a column; ends on submit or cancel | a card skeleton at the bottom of that column labelled "{Actor} is adding a card"; on submit the real card replaces it |
| Edit card title / description | starts on the first change in the edit field; ends on save or cancel | card tag "{Actor} is editing", live outline |
| Comment | starts on the first keystroke in the comment box; ends on submit, on clearing the box, or after 5 s idle | card tag "{Actor} is typing a comment"; inside the open card dialog, a "{Actor} is typing…" line above the comments |
| Move card (drag or keyboard move) | starts at drag start / keyboard pick-up; ends on drop or cancel | card tag "{Actor} is moving this", card highlighted in place; on drop, the card animates to its new place |
| Upload attachment | from upload start to finish or failure | card tag "{Actor} is uploading a file"; the open dialog shows it in the attachments area |
| Column: add | composer open to submit or cancel | a column skeleton at the end "{Actor} is adding a column" |
| Column: rename | edit start to save or cancel | column header tag "{Actor} is renaming" |
| Column: reorder | drag start to drop or cancel | column header tag "{Actor} is moving this column"; on drop, the column animates to its place |

- Instant actions with no "in progress" phase (delete card, delete column) send no signal. Only
  their result animates (section 4.3).
- Every active signal also appears in the activity feed as a LIVE row (the part-1 `LiveEntry` slot),
  with the text from the table, e.g. "Dan is typing a comment on 'Fix login'". The LIVE row
  disappears when its signal ends. The finished action then appears as its normal DONE or DENIED
  row.
- The card face already has the live slot (`CardFace` `live?: { actor, verb }`, from part 1). If
  several people act on one card, show the most recent signal and add "+1" for each extra actor.
- A tab never shows its own signals back to itself.

### 4.2 Ghosts

- A tick picks one ghost and one action, as today. The ghost announces the action, waits a random
  delay, performs it, and ends the signal. Delays: move 3–5 s, edit title 4–7 s, create 4–7 s,
  comment 6–10 s.
- Dan maps onto the rows above: create becomes Add card, edit_title becomes Edit card, comment
  becomes Comment, move becomes Move card.
- Olena's attempts announce "Olena is moving this" or "Olena is editing". After the delay her write
  is rejected by RLS, as today. Other windows then show the card tag switching to a red "DENIED" for
  about 2 s before it clears, and the feed shows her DENIED row. This is the RLS moment of the demo,
  so it must be visible.
- If the ghost's action fails for another reason (for example the card was deleted meanwhile), the
  signal ends with no result.

### 4.3 Result animations

Animations are small and serve noticing, never decoration. Each is at most about 300 ms. With
`prefers-reduced-motion` they are replaced by an instant change (no slide or flip), consistent with
the Plan 7 reduced-motion rules.

| Result arriving from someone else | Animation |
|---|---|
| Card moved | the card slides from its old slot to its new one (FLIP) |
| Card created | the skeleton flips into the real card with the split-flap motion; the shell spec reserved this motion for LIVE, and this is that use |
| Title edited | the title text flaps once |
| Comment added | the comment fades and slides in |
| Card or column deleted | it fades and collapses its space |
| Column moved | the column slides to its place |

Own actions keep today's optimistic behaviour and are not animated again when the echo arrives.

### 4.4 Presence

The board header shows a row of avatars for everyone on the board now, at most 5 plus "+N".
Hovering or focusing an avatar shows the name.

- Presence is keyed by browser (section 4.6). Several tabs of one browser show once. Several
  browsers on one account show as one avatar with a count, e.g. "Alice ×3".
- Anonymous visitors on a public board count only as "+N watching". They have no identity to show.
- Dan and Olena appear with a small "ghost" mark, even between ticks, on the boards of teams they
  belong to (today the Acme boards: Product Launch and Public Roadmap), because they really act
  there every minute. They do not appear on other demo boards such as Eve's Side Project. My call:
  the avatars are derived from data (the board team's membership of the ghost accounts), not
  hardcoded in the client. They are not real presence, since ghosts hold no connection (section 3),
  and the README says so. Anyone who can see the board sees them, including signed-out visitors on
  Public Roadmap.
- Presence is shown only where it makes sense: board pages, not the team list.

Exact placement and look are decided within the Airport signs world (DESIGN.md) by the builder, as
in part 1. The live colour is `#5BC0DE` dark and `#0284C7`/`#0369A1` light, as in the shell spec.

### 4.6 Identity of the actor (owner's decision)

Demo visitors share four accounts (alice, bob, victor, eve via the demo login), so "same account"
does not mean "same person". Identity is therefore per **browser**:

- Each browser gets a random client id, kept in `localStorage`. Every signal and presence entry
  carries it next to the user id.
- Signal from the same browser (another tab): labelled "You · other tab".
- Signal from the same account in a different browser: "{Name} (another visitor)". This applies even
  when it is really the owner in a second browser; there is no cross-browser identity.
- Signal from a different account: "{Name}". Ghosts: their name.
- A tab still never shows its own signals (filter by a per-tab id as well).
- The client id is only a label. It plays no part in authorization, which stays with the account
  and RLS (section 5).

### 4.5 Accessibility

- Signals are visual. The screen-reader politeness rules from Plan 7's announcements module apply:
  results are announced as today, and start/heartbeat signals are **not** announced, which would be
  too noisy. The DENIED flash is announced once ("Olena's edit was denied by RLS").
- Skeletons and tags carry text, so their meaning does not rely on colour.

## 5. Authorization (the RLS exhibit)

- Board channels become **private** Realtime channels. The topic is derived from the board id. The
  existing Postgres Changes subscription moves onto the private channel or keeps a separate one;
  that is the builder's call, as long as nothing on a board is reachable on a public channel.
- RLS policies on `realtime.messages`:
  - **Receive** (select: join, hear broadcasts, see presence): `private.can_read_board(board)`. Anon is
    included, so public boards stay watchable signed out, matching table reads today.
  - **Send broadcast** (insert, extension `broadcast`): members of the board's team, any role
    (changed 2026-12-17 after the PR #12 review: with `can_read_board`, any signed-in outsider on a
    public board could post a fake "Alice: DENIED" to every viewer). Viewers may send, because a signal is cosmetic and the real
    barrier is the write itself. This is how Olena's announcement reaches others before RLS rejects
    her write. Anon may not send.
  - **Track presence** (insert, extension `presence`): members of the board's team, any role. Anonymous visitors only receive presence, so the "+N watching"
    count comes from a counter-only mechanism of the builder's choice, or is dropped if it cannot be
    done without letting anon write. Dropping it is acceptable.
- Signal payloads carry ids, an action kind, a display name and the target's title. They are no more
  than the receiver could already read from the board.
- The payload's actor is self-declared by the sender. Spoofing another name in a cosmetic signal is
  accepted. It cannot change data. Document this honestly in the README.
- On a public board, team members' display names (and their presence) reach everyone who can read
  the board, signed-out visitors included. Names are user-chosen and cosmetic, but they are visible;
  the README says so.
- pgTAP covers each policy branch: member, viewer, outsider, anon on a public board, and anon on a
  private board. It covers both receive and send, using rolled-back transactions as the existing
  tests do.
- The README gets a short "Realtime Authorization" section next to the existing RLS explanations.

## 6. Ghost schedule

- `ghost-tick` runs every minute (`* * * * *`).
- A tick must never run concurrently with the daily reset. Today's protection (the reset at 03:01
  being off the `*/3` grid) stops working. The builder picks the mechanism, for example the tick
  skipping when a reset is in progress or during a short window around it. A test or a documented
  check must prove it.
- A tick, including its announce delay, finishes well inside the 30 s `pg_net` timeout. The longest
  delay is 10 s.
- Update the "every 3 minutes" mentions (`README.md`, `scripts/local-cron.sh`).

## 7. Robustness rules

- Heartbeat every 3 s while active. Receivers expire a signal 8 s after its last message.
- If the channel drops and reconnects, receivers clear all remote signals and rebuild from new
  messages.
- A signal for a card or column that no longer exists is dropped.
- Comment idle-end: no keystroke for 5 s ends "typing".
- Outgoing heartbeats pause while the tab is hidden (`visibilitychange`). Others then see the signal
  expire. This is acceptable.
- Sending is fire-and-forget. A failed send never blocks or fails the user's action.

## 8. Free-tier budget

- Edge Functions: 1 tick per minute is about 43k invocations/month, against a quota of 500k.
- Realtime messages: each active signal costs about one message every 3 s per receiver. Demo traffic
  is a few viewers, so this stays far under the free monthly message quota.
- Concurrent connections are unchanged: one channel per open board tab.
- Before shipping, the builder confirms the current Supabase free-tier Realtime quotas and notes them
  in the budget table of the main spec.

## 9. Testing

- **Unit**: the signal store (start, heartbeat, end, expiry, reconnect clear, own-tab filtering,
  multi-actor "+N"), and payload to view-model mapping.
- **pgTAP**: the realtime.messages policies (section 5).
- **Edge Function**:
  - announce, then act, then end, in order;
  - Olena's DENIED path ends with the denied signal;
  - the tick skips during the reset window.
- **E2E (Playwright)**: two browser contexts on one board.
  - Opening the Add card composer in A shows a skeleton in B, and the submitted card replaces it.
  - Typing a comment in A shows "typing a comment" in B.
  - A drag in A shows "moving" in B and the card lands.
  - Closing A's page mid-typing clears B's tag within the expiry window.
  - Presence shows both.
  - An outsider's context cannot join a private board channel.
- The existing suites stay green. Integration tests already run with `fileParallelism: false`
  because of ghost traffic on the public demo board. Every-minute ticks make that noise more likely,
  so tests must not assume a quiet board.

## 10. Left to the builder

- Channel topic naming and the payload schema (a typed union of signal kinds is expected).
- Where the signal store lives (a context next to `useBoardRealtime` is the obvious place) and how it
  feeds `CardTile`/`CardFace`, `ColumnView`, `CardDialog`/`Comments`/`Attachments` and
  `Rail` → `ActivityFeed`.
- The animation technique (CSS/FLIP or dnd-kit's own transitions), within section 4.3's limits.
- The reset-overlap mechanism (section 6).
- The visual details of the skeletons, presence row and DENIED flash, within DESIGN.md.
