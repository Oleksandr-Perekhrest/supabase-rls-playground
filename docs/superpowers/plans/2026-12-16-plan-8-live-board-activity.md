# Plan 8: Live Board Activity (people and ghosts) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everyone on a board sees what others are doing while they do it: people in other tabs, browsers and accounts, and the ghosts, who announce, wait, then act. Results land with small animations, the board header shows who is present, and the ghost tick runs every minute.

**Architecture:**
- Signed-out visitors on a public board get the same channel in receive-only mode (Task 7b).
- Each board gets one **private** Realtime channel, topic `board:<uuid>`. It carries:
  - the existing Postgres Changes invalidations, moved out of `useBoardRealtime`;
  - Broadcast `live` messages (start, beat, end, denied);
  - Presence.
- RLS policies on `realtime.messages` decide who can join and send. These are the new RLS exhibit.
- A pure signal reducer (`web/src/live/signals.ts`) turns messages into UI state. A per-board store makes that state readable both inside the board and from the Rail, which renders outside `BoardPage`.
- Ghosts send the same messages through Realtime's HTTP broadcast endpoint with their own JWT, so RLS applies to them too.
- A `private.ghost_tick_due()` guard keeps the every-minute tick away from the 03:01 reset.

**Tech Stack:**
- Supabase: Realtime Broadcast/Presence with private channels, Postgres 17 RLS, pg_cron, Deno Edge Functions
- React 19, TanStack Query 5, `@supabase/supabase-js` ^2.120, `@dnd-kit` 6/10, Tailwind v4 tokens
- Tests: Vitest (node env, unit and integration), pgTAP, Playwright

**Spec:** `docs/superpowers/specs/2026-12-16-live-board-activity-design.md`. It builds on `docs/superpowers/specs/2026-12-16-ui-redesign-shell-design.md` and `DESIGN.md`.

## Global Constraints

- **Branch and copy.** Work on branch `ui-redesign-part-2`. All code, UI text, comments and commits are in English. Code style: no semicolons, single quotes. Do not run `prettier --write` with the default config.
- **Authorization lives in Postgres.**
  - No `service_role` in `web/src` or in `ghost-tick`. Ghosts act and broadcast as themselves (anon key plus their own JWT).
  - Signals are cosmetic. A failed send never blocks or fails the user's action: fire and forget, with errors swallowed.
- **Plan 6 keep-list of accessible names and selectors still binds.** It is in `docs/superpowers/plans/2026-12-16-plan-6-ui-redesign-shell.md`, Global Constraints, the bullet that starts "Keep these accessible names".
  - `data-testid="card"` stays on each card button and on nothing else.
  - A card button's inner text stays the title, plus the assignee name when assigned. **So no live tag text may render inside the card button.** Tags render as siblings inside the `<li>`.
  - Regions stay named by column name.
- **New accessible names and test ids, all exact:**
  - `aria-label="On this board"` on the presence list (`<ul>`).
  - `data-testid="live-tag"` on every live tag: card and column header.
  - `data-testid="live-skeleton"` on add-card and add-column skeletons.
  - `data-testid="live-typing"` on the dialog's typing line.
- **Copy.**
  - Verbs: `adding a card`, `editing`, `typing a comment`, `moving this`, `uploading a file`, `adding a column`, `renaming`, `moving this column`.
  - Labels: `You · other tab`, `{Name} (another visitor)`, `{Name}`.
  - A tag reads `{label} is {verb}`. A denied tag reads `{label}: DENIED`.
- **Timing constants** live in `web/src/live/protocol.ts`:
  - `HEARTBEAT_MS = 3000`
  - `EXPIRE_MS = 8000`
  - `COMMENT_IDLE_MS = 5000`
  - `DENIED_LINGER_MS = 2000`
  - `MAX_AVATARS = 5`
- **Motion and accessibility.**
  - Result animations are at most 300 ms. Under `prefers-reduced-motion: reduce` the change is instant.
  - Start and heartbeat signals are never announced to screen readers. A DENIED flash is announced once: `{label}'s {edit|move} was denied by RLS`.
- **Palette.** Owner-pinned palette and Plan 6 tokens only (`live`, `live-ink`, `rejected`, …). No raw hex. WCAG 2.2 AA in both themes. axe (`web/e2e/a11y.spec.ts`) stays clean.
- **Pure modules stay pure.** `web/src/live/protocol.ts`, `signals.ts`, `presence.ts`, `action.ts` and `changes.ts` must not import `lib/supabase.ts`, React or `demo/*`. Unit tests run in node.
- **Fixtures and commands.**
  - Demo board ids change at every reset, so never hard-code them. Use the helpers in `web/e2e/demo.ts` and `web/e2e/helpers.ts`.
  - Run web commands from `web/`. Integration and e2e need the local stack: `supabase start`, `../scripts/functions-env.sh`, `../scripts/local-env.sh`.
- **Every task ends green on all of these:**
  - `npm run lint && npm run typecheck && npm run test:unit`
  - `supabase test db` from the repo root
  - `npm run test:integration`
  - the full `npm run test:e2e`

## Review Focus

1. **A tab dies mid-action**: closed, crashed or offline. Others must lose the tag or skeleton within `EXPIRE_MS` (8 s). It must never stick. Task 3 pins this with a reducer unit test. Task 5 pins it with an e2e test that closes the sender page mid–Add card, and Task 6 with one that closes it mid-typing. Senders also send a best-effort `end` on `pagehide` (Task 4).
2. **Someone who cannot see the board subscribes to its topic.** This covers an outsider, anon on a private board, and a **public** (non-private) channel with the same `board:<uuid>` topic. None of them may hear broadcasts or presence. Task 4 pins all three with an integration test.
3. **Two people act on one card at once.** The card shows the most recently *started* signal (`startedAt`, not the heartbeat time) plus `+1`, with no flip-flopping between heartbeats. When one of them ends, the other's tag stays. Task 3 pins this with a unit test.
4. **The reset at 03:01 UTC while ticks run every minute.** No tick may start at 03:00, 03:01 or 03:02 UTC. Task 2 pins this with pgTAP on `private.ghost_tick_due`.
5. **Own echoes.** My own drop or card creation must not replay an animation or show my own tag in the tab that did it. Tasks 3 and 8 pin this with unit tests (own-tab filter, and `remoteChanges` excluding own ids).

---

### Task 1: Realtime Authorization policies and the ghost roster RPC

**Files:**
- Create: `supabase/migrations/20261216000200_live_board.sql`
- Create: `supabase/tests/database/160-live-board.test.sql`
- Modify: `web/src/lib/database.types.ts` (regenerate with `npm run gen:types`)

**Interfaces:**
- Produces, used by Tasks 4, 7 and 8:
  - SQL `private.topic_board(p_topic text) returns uuid`. It returns the board id for exactly `board:<canonical lowercase uuid>`, otherwise `null`, and never raises. Immutable, `search_path = ''`. Execute is granted to `anon, authenticated`.
  - Policy `board_live_receive` on `realtime.messages`: `for select to anon, authenticated using (private.can_read_board(private.topic_board((select realtime.topic()))))`. There is no extension filter, because Postgres Changes joins on the same private channel.
  - Policy `board_live_send` on `realtime.messages`: `for insert to authenticated with check (extension in ('broadcast', 'presence') and private.can_read_board(private.topic_board((select realtime.topic()))))`.
  - Both policies get a `comment on policy` in the house style, e.g. 'Anyone who can read the board can join its live channel…'.
  - `public.board_ghosts(p_board_id uuid) returns table (display_name text)`. It is `security definer`, `stable` and `search_path = ''`. It returns the display names of `profiles.kind = 'ghost'` members of the board's team, ordered by name, and returns nothing unless `private.can_read_board(p_board_id)`. Execute is granted to `anon, authenticated`. Anon cannot read `profiles.kind`, which is why this is an RPC.

- [ ] **Step 1: Write the failing pgTAP test** `160-live-board.test.sql`. Use `tests.make_acme()`, plus `tests.create_user('ghosty', 'ghost')` added to Acme as `member`. Set the topic with `select set_config('realtime.topic', 'board:' || <acme board id>, true)` before each probe. Insert probe rows as `(topic, extension, payload, event, private)` with values `(<topic>, 'broadcast', '{}', 'live', true)`. For select probes, insert one row as postgres first, then count it under each role. Cases:

```sql
select is(private.topic_board('board:' || <id>), <id>, 'topic_board parses a board topic');
select is(private.topic_board('board:' || upper(<id>::text)), null, 'non-canonical uuid is rejected');
select is(private.topic_board('board:nope'), null, 'garbage is null, not an error');
select is(private.topic_board('team:' || <id>), null, 'other prefixes are null');
-- send (insert) as each role, extension 'broadcast'
alice, bob, victor: lives_ok;   eve: throws_ok '42501';   anon: throws_ok '42501'
-- presence insert as victor: lives_ok; extension 'postgres_changes' insert as bob: throws_ok '42501'
-- receive (select) the probe row: bob 1, victor 1, eve 0, anon 0 (private board)
-- after publishing the board (as alice: update boards set is_public = true): anon select 1, anon insert still throws;
--   eve (signed-in outsider) select 1 AND insert lives_ok: on a public board any signed-in reader may send (spec §5 "authenticated with can_read_board"; README says so)
-- board_ghosts: bob -> {'ghosty'}; eve -> {}; anon on private board -> {}; anon on public board -> {'ghosty'}
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `supabase test db` from the repo root.
Expected: FAIL. `private.topic_board` does not exist.

- [ ] **Step 3: Write the migration** `20261216000200_live_board.sql` with the three objects and the grants above.

- [ ] **Step 4: Run all the database tests**

Run: `supabase db reset && supabase test db`
Expected: all files PASS, including `110-realtime.test.sql`, which is unchanged (the publication list does not change).

- [ ] **Step 5: Regenerate the types and confirm the only change is the new RPC**

Run: `cd web && npm run gen:types && git diff --stat src/lib/database.types.ts && npm run typecheck`
Expected: only `board_ghosts` is added. `npm run gen:policies` leaves `policies.generated.json` byte-identical (it reads `public` and `storage` only). Check with `git diff --exit-code src/lib/policies.generated.json`.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261216000200_live_board.sql supabase/tests/database/160-live-board.test.sql web/src/lib/database.types.ts
git commit -m "feat(db): private board channels authorized by RLS on realtime.messages, ghost roster RPC"
```

---

### Task 2: Ghost tick every minute, never near the reset

**Files:**
- Create: `supabase/migrations/20261216000300_ghost_every_minute.sql`
- Modify: `supabase/tests/database/140-cron.test.sql`
- Modify: `scripts/local-cron.sh` (line 29 message)
- Modify: `README.md` (lines 36 and 56, and the budget row at line 304)

**Interfaces:**
- Produces `private.ghost_tick_due(p_at timestamptz) returns boolean`. It is false when `p_at at time zone 'utc'` falls in 03:00:00–03:02:59, and true otherwise. Execute is revoked from `public, anon, authenticated`.
- The cron job `ghost-tick` is rescheduled with `cron.alter_job` (or `cron.schedule` with the same name). New schedule and command: `* * * * *` and `select private.invoke_edge_function('ghost-tick') where private.ghost_tick_due(now())`.

- [ ] **Step 1: Update `140-cron.test.sql`** (raise `select plan(11)` to `select plan(17)`)
  - Change the existing ghost-tick schedule assertion (line 9) to `'* * * * * select private.invoke_edge_function(''ghost-tick'') where private.ghost_tick_due(now())'`.
  - Add these assertions:

```sql
select is(private.ghost_tick_due('2026-12-16 02:59:59+00'), true, 'tick at 02:59 UTC');
select is(private.ghost_tick_due('2026-12-16 03:00:00+00'), false, 'no tick at 03:00 UTC');
select is(private.ghost_tick_due('2026-12-16 03:01:30+00'), false, 'no tick during the 03:01 reset');
select is(private.ghost_tick_due('2026-12-16 03:02:59+00'), false, 'no tick at 03:02 UTC');
select is(private.ghost_tick_due('2026-12-16 03:03:00+00'), true, 'ticks resume at 03:03 UTC');
select is(private.ghost_tick_due('2026-12-16 05:01:00+02'), false, 'evaluated in UTC, not session time zone');
```

- [ ] **Step 2: Run it**

Run: `supabase test db`
Expected: FAIL on the schedule string and on the missing function.

- [ ] **Step 3: Write the migration.** Fix the reset comment as well: the reset stays at `1 3 * * *`, now protected by the guard.

- [ ] **Step 4: Run the database tests again**

Run: `supabase db reset && supabase test db`
Expected: PASS.

- [ ] **Step 5: Update the docs**
  - `scripts/local-cron.sh` echo: "ghosts tick every minute".
  - README lines 36 and 56: "every minute".
  - README budget row: `~43k/month (every minute)`.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261216000300_ghost_every_minute.sql supabase/tests/database/140-cron.test.sql scripts/local-cron.sh README.md
git commit -m "feat(db): ghost tick every minute, skipped around the daily reset"
```

---

### Task 3: Live protocol, signal reducer, presence and action controller (pure)

**Files:**
- Create: `web/src/live/protocol.ts`, `web/src/live/signals.ts`, `web/src/live/presence.ts`, `web/src/live/action.ts`
- Test: `web/src/live/protocol.test.ts`, `web/src/live/signals.test.ts`, `web/src/live/presence.test.ts`, `web/src/live/action.test.ts`

**Interfaces:**
- Produces, in `protocol.ts`:

```ts
export const LIVE_EVENT = 'live'
export const HEARTBEAT_MS = 3000, EXPIRE_MS = 8000, COMMENT_IDLE_MS = 5000, DENIED_LINGER_MS = 2000, MAX_AVATARS = 5
export type LiveKind = 'card.add' | 'card.edit' | 'card.comment' | 'card.move' | 'card.upload' | 'column.add' | 'column.rename' | 'column.move'
export type LivePhase = 'start' | 'beat' | 'end' | 'denied'
export type LiveActor = { userId: string; name: string; clientId: string; tabId: string; ghost: boolean }
export type LiveTarget = { cardId?: string; columnId?: string; title?: string }
export type LiveMessage = { v: 1; sid: string; phase: LivePhase; kind: LiveKind; target: LiveTarget; actor: LiveActor }
export const VERB: Record<LiveKind, string>   // the exact verbs from Global Constraints
export function boardTopic(boardId: string): string            // `board:${boardId}`
export function parseLiveMessage(raw: unknown): LiveMessage | null
```

- `parseLiveMessage` returns `null` in any of these cases:
  - `v !== 1`;
  - an unknown kind or phase;
  - any string longer than 200 characters;
  - a `card.*` kind other than `card.add` without `target.cardId`;
  - a `column.rename` or `column.move` without `target.columnId`;
  - a `card.add` without `target.columnId`.
- Produces, in `signals.ts`:

```ts
export type Me = { userId: string | null; clientId: string; tabId: string }
export type Signal = LiveMessage & { startedAt: number; at: number; deniedAt: number | null }   // startedAt: first message seen for the sid; at: last message
export type SignalState = ReadonlyMap<string, Signal>          // keyed by sid
export const EMPTY: SignalState
export function applyMessage(s: SignalState, m: LiveMessage, now: number, me: Me): SignalState
export function expire(s: SignalState, now: number): SignalState
export function actorLabel(a: LiveActor, me: Me): string
export type Tag = { text: string; denied: boolean; extra: number }   // text e.g. 'Dan is moving this' / 'Olena: DENIED'
export function cardTag(s: SignalState, cardId: string, me: Me): Tag | null
export function columnTag(s: SignalState, columnId: string, me: Me): Tag | null   // column.rename / column.move only
export function addingCards(s: SignalState, columnId: string, me: Me): string[]   // labels, oldest first
export function addingColumns(s: SignalState, me: Me): string[]
export function typingOn(s: SignalState, cardId: string, me: Me): string[]
export function uploadingOn(s: SignalState, cardId: string, me: Me): string[]
export function liveEntries(s: SignalState, me: Me, exists: (t: LiveTarget) => boolean): LiveEntry[]   // LiveEntry from boards/departures.ts; drops signals whose card/column is gone (spec §7)
export function deniedAnnouncements(prev: SignalState, next: SignalState, me: Me): string[]
```

- Produces, in `presence.ts`:

```ts
export type PresenceMeta = { userId: string; name: string; clientId: string }
export type Avatar = { key: string; name: string; count: number; self: boolean; ghost: boolean }
export function presenceAvatars(state: Record<string, PresenceMeta[]>, ghosts: string[], me: Me): { shown: Avatar[]; more: number }
```

- Produces, in `action.ts` (timers injected, so it is testable with `vi.useFakeTimers()`):

```ts
export type ActionDeps = { send: (m: Omit<LiveMessage, 'v' | 'actor'>) => void; newId: () => string; isVisible: () => boolean }
export function createLiveAction(deps: ActionDeps, kind: LiveKind, opts?: { idleMs?: number }): {
  start(target: LiveTarget): void   // no-op while active with the same target; a new target ends the old sid first
  touch(): void                     // restarts the idle timer (idleMs) and starts if inactive with the last target
  end(): void                       // sends 'end' once; no-op when inactive
  dispose(): void                   // end() + clear timers
  readonly active: boolean
}
```

- [ ] **Step 1: Write the failing tests.** Each assertion below must appear.

**`protocol.test.ts`**
- `parseLiveMessage` accepts a valid `card.comment` start.
- It rejects:
  - `v: 2`;
  - `kind: 'card.delete'`;
  - a `card.move` without `cardId`;
  - a 201-character name;
  - `null` and arrays.
- `boardTopic('x')` is `'board:x'`.

**`signals.test.ts`.** Use `me = { userId: 'u1', clientId: 'c1', tabId: 't1' }`.

Lifecycle and expiry:
- A start from the same `tabId` is ignored: the state stays `EMPTY`.
- A start from `userId: 'u1', clientId: 'c1', tabId: 't2'` labels as `'You · other tab'`.
- `userId: 'u1', clientId: 'c9'` labels as `'Alice (another visitor)'` when name is `'Alice'`.
- `userId: 'u2'` labels as `'Bob'`.
- start → `expire(now + 7999)` keeps the signal. `expire(now + 8000)` drops it.
- A `beat` at +5000 resets `at`, so `expire(+12000)` still keeps the signal.
- A `beat` for an unknown sid creates the signal (late joiner, reconnect, a tab returning from hidden).
- `end` removes the signal.
- `denied` sets `deniedAt`. `cardTag` then returns `{ text: 'Olena: DENIED', denied: true, extra: 0 }`. `expire(deniedAt + 2000)` drops it.

Multi-actor:
- Two actors start `card.move` and `card.edit` on card `k`. `cardTag` returns the latest by `startedAt`, with `extra: 1`. A later `beat` from the first actor does not change which tag is shown.
- Ending the latest leaves the other actor's tag, with `extra: 0`.

Feed and announcements:
- `liveEntries` text per kind: `card.add` → `is adding a card`, `card.edit` → `is editing "T"`, `card.comment` → `is typing a comment on "T"`, `card.move` → `is moving "T"`, `card.upload` → `is uploading a file`, `column.add` → `is adding a column`, `column.rename` → `is renaming column "T"`, `column.move` → `is moving column "T"` (T = `target.title`; omit the quoted part when absent).
- `liveEntries` for Dan typing on "Fix login" gives `[{ id: sid, actorName: 'Dan', text: 'is typing a comment on "Fix login"' }]`, and `[]` when `exists` returns false for that card.
- `addingCards(s, col, me)` returns `['Dan']` for a `card.add` on `col` and nothing for another column.
- `deniedAnnouncements` returns `["Olena's edit was denied by RLS"]` once, on the transition into denied, and `[]` on the next call with the same state.

**`presence.test.ts`**
- Three metas for user `u2` with clientIds `a`, `b`, `b` give one avatar `{ name: 'Bob', count: 2 }`.
- Self (`userId === me.userId`) sorts first with `self: true`.
- Ghosts `['Dan', 'Olena']` are appended with `ghost: true`.
- Seven distinct users give `shown.length === 5` and `more === 2`.

**`action.test.ts`** (fake timers)
- `start` sends `start` once.
- Heartbeats go out every 3000 ms while visible, and none while `isVisible()` is false.
- `end` sends `end` once, and a second `end` is a no-op.
- With `idleMs: 5000`, `touch()` starts the action, and no further `touch` for 5000 ms sends `end`.
- `start` with a different target ends the old sid and starts a new one.
- `dispose` while active sends `end`.

- [ ] **Step 2: Run the tests**

Run: `npm run test:unit -- src/live`
Expected: FAIL, the modules are missing.

- [ ] **Step 3: Implement the four modules** with the signatures above. Use an immutable `Map` copy per change. `DENIED` phrasing uses `edit` for `card.edit`, and `move` for `card.move` and `column.move`.

- [ ] **Step 4: Run the checks**

Run: `npm run test:unit -- src/live && npm run lint && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/live
git commit -m "feat(web): live signal protocol, reducer, presence grouping and action controller"
```

---

### Task 4: Private board channel, live store and senders

**Files:**
- Create: `web/src/live/identity.ts`, `web/src/live/store.ts`, `web/src/live/BoardLiveProvider.tsx`, `web/src/live/useLiveAction.ts`
- Delete: `web/src/boards/useBoardRealtime.ts` (its body moves into the provider)
- Modify: `web/src/boards/BoardPage.tsx` (wrap `BoardView`'s content in `<BoardLiveProvider boardId={board.id}>`, and remove the `useBoardRealtime` call)
- Modify: `README.md` (Realtime bullet near line 25, plus a new "Realtime Authorization" section next to the RLS explanations)
- Test: `web/tests/integration/live-channel.test.ts`

**Interfaces:**
- Consumes the Task 1 policies and RPC, and the Task 3 protocol, signals and action modules.
- Produces:

```ts
// identity.ts
export const TAB_ID: string                                         // crypto.randomUUID() at module load
export function clientId(storage: Storage | null): string           // localStorage key 'live.clientId', created once
// store.ts (module-level registry; readable from the Rail, which is outside the provider)
export type LiveStore = { get(): SignalState; dispatch(m: LiveMessage, now: number): void; tick(now: number): void; clear(): void; subscribe(fn: () => void): () => void }
export function liveStore(boardId: string): LiveStore
export function useLiveSignals(boardId: string | null): SignalState  // useSyncExternalStore
export function useLiveMe(): Me                                      // auth user id + clientId(localStorage) + TAB_ID
// BoardLiveProvider.tsx
export function BoardLiveProvider(props: { boardId: string; receiveOnly?: boolean; children: ReactNode }): JSX.Element
export function useLiveSend(): (m: Omit<LiveMessage, 'v' | 'actor'>) => void   // no-op when anon, no profile, or not SUBSCRIBED
export function usePresence(): Record<string, PresenceMeta[]>
// useLiveAction.ts
export function useLiveAction(kind: LiveKind, opts?: { idleMs?: number }): { start(t: LiveTarget): void; touch(): void; end(): void }
```

- **Provider behaviour.**
  - It opens `supabase.channel(boardTopic(boardId), { config: { private: true, broadcast: { self: false }, presence: { key: clientId } } })`.
  - The Postgres Changes bindings and the 200 ms batched invalidation from `useBoardRealtime.ts` move verbatim, including its delete comment.
  - It listens with `.on('broadcast', { event: LIVE_EVENT }, …)`, runs the payload through `parseLiveMessage`, then calls `liveStore(boardId).dispatch`.
  - It runs `.on('presence', { event: 'sync' }, …)`, which sets presence state from `channel.presenceState()`.
  - It calls `track({ userId, name, clientId })` after SUBSCRIBED, only when signed in, with the name from `useProfile()`.
  - An interval calls `store.tick(Date.now())` every 1000 ms.
  - `useLiveAction` registers a `pagehide` listener that sends `end` for an active action (best effort), so a reload or closed tab clears at once instead of after `EXPIRE_MS`.
  - A `receiveOnly` prop (Task 7b) skips `track` and makes `useLiveSend` a no-op.
  - The store clears on every SUBSCRIBED and on unmount.
  - The channel is removed on unmount.
- **Sending.** The provider sends with `channel.send({ type: 'broadcast', event: LIVE_EVENT, payload })`, adding `v: 1` and the actor `{ userId, name, clientId, tabId: TAB_ID, ghost: false }`, inside `try/catch`.
- **`useLiveAction`.** It wraps `createLiveAction` with `send` from `useLiveSend`, `newId: crypto.randomUUID` and `isVisible: () => document.visibilityState === 'visible'`. It calls `dispose()` on unmount.

- [ ] **Step 1: Write the failing integration test** `live-channel.test.ts`.
  - Add a helper `join(client, topic, { private: boolean })` that resolves to the subscribe status, `'SUBSCRIBED'` or `'CHANNEL_ERROR'`, within 10 s.
  - Call `setAuth` first, as `realtime.test.ts` does.
  - Fixture: `createTeamWithBoard(alice)`; add bob as `member` and victor as `viewer` with `admin.from('team_members').insert(...)`; eve stays an outsider. Build `anon = createClient(url, anonKey)`.
  - Every case uses fresh clients (or `removeAllChannels()` first): realtime-js 2.120 `client.channel(topic)` returns an existing channel with the same topic, which would make an isolation case vacuous.
  - Every client that tracks presence also registers `on('presence', { event: 'sync' }, …)`, because presence is only enabled at join when a presence binding exists.
  - The public-topic case asserts eve's public join reached `SUBSCRIBED` before asserting silence.

Cases:

```ts
it('members and viewers join and hear each other; viewers may send', ...)   // bob + victor SUBSCRIBED; victor sends {event:'live'}, bob receives it
it('outsiders and anon cannot join a private board channel', ...)            // eve, anon → CHANNEL_ERROR
it('anon can listen on a public board but cannot send', ...)                 // alice publishes; anon SUBSCRIBED and receives bob's message; anon.send(...) never reaches bob within 3 s
it('a public channel with the same topic hears nothing', ...)               // eve joins board:<id> with private:false; bob sends; eve receives nothing within 3 s
it('presence lists both members', ...)                                       // bob and victor track; bob's presenceState has 2 keys
```

  - If the public-topic case fails, i.e. public and private subscribers share broadcasts in the local Realtime version, stop and report. The fix is a project setting (Realtime "private channels only"), and that is the owner's call because it affects `realtime.test.ts`.

- [ ] **Step 2: Run it**

Run: `npm run test:integration -- live-channel`
Expected: the authorization cases PASS once Task 1 is in. Confirm the test can fail: on a scratch stack run `drop policy board_live_send on realtime.messages` through psql, check the viewer-send case FAILS, then `supabase db reset` to restore it. Never edit the committed migration for this.

- [ ] **Step 3: Implement** `identity.ts`, `store.ts`, `BoardLiveProvider.tsx` and `useLiveAction.ts`. Wire the provider into `BoardView` and delete `useBoardRealtime.ts`.

- [ ] **Step 4: Run the existing live suites**

Run: `npm run test:integration && npx playwright test e2e/realtime.spec.ts e2e/public-board.spec.ts`
Expected: PASS. Existing Postgres Changes behaviour is unchanged on the private channel. (The signed-out public board has no live code yet; Task 7b adds it.)

- [ ] **Step 5: Update the README**
  - The Realtime bullet links `web/src/live/BoardLiveProvider.tsx` instead of `useBoardRealtime.ts`.
  - The new short section "Realtime Authorization" names the two policies and what they allow.
  - It states that signal names are self-declared and cosmetic, and that on a public board any signed-in reader may send them.
  - It states that ghost avatars come from `board_ghosts` and are not real presence.

- [ ] **Step 6: Commit**

```bash
git add web/src/live web/src/boards/BoardPage.tsx web/tests/integration/live-channel.test.ts README.md
git rm web/src/boards/useBoardRealtime.ts
git commit -m "feat(web): private board channel with live signals and presence"
```

---

### Task 5: Live signals on the board (cards, columns, drags, add skeletons)

**Files:**
- Create: `web/src/live/LiveTag.tsx`, `web/src/live/LiveSkeleton.tsx`
- Modify: `web/src/boards/CardFace.tsx`, `web/src/boards/CardFace.test.tsx`, `web/src/boards/CardTile.tsx`, `web/src/boards/ColumnView.tsx`, `web/src/boards/BoardPage.tsx`
- Test: `web/e2e/live.spec.ts`

**Interfaces:**
- Consumes `useLiveSignals`, `useLiveMe`, `useLiveAction`, `cardTag`, `columnTag`, `addingCards` and `addingColumns`.
- **`CardFace` prop change.** `live?: { actor; verb }` becomes `live?: 'live' | 'denied'`, which controls the outline only: the live token for `'live'` and the rejected token for `'denied'`. The tag text moves out of `CardFace`.
- `LiveTag({ tag }: { tag: Tag })` renders `data-testid="live-tag"`. It shows `tag.text`, then `+{extra}` when `extra > 0`. It uses the `live-ink` colour, or `rejected` when `denied`.
- `LiveSkeleton({ label, verb }: { label: string; verb: 'adding a card' | 'adding a column' })` renders `data-testid="live-skeleton"` with the text `{label} is {verb}`.
- **Placement.** `CardTile` renders `<LiveTag>` after the `<button>`, inside the `<li>`. `ColumnView` renders the column `LiveTag` below the header bar, and one `LiveSkeleton` per `addingCards` entry after the card list. `BoardView` renders one column-sized `LiveSkeleton` per `addingColumns` entry after the columns.
- **Senders.**
  - `ColumnView`:
    - the add-card composer runs `card.add` from open to submit or cancel, with target `{ columnId }`;
    - rename runs `column.rename` from open to save or cancel, with target `{ columnId, title: column.name }`.
  - `BoardView`:
    - the add-column form runs `column.add`, with target `{}`;
    - `onDragStart` starts `card.move` (target `{ cardId, title }`) or `column.move` (target `{ columnId, title: name }`);
    - `onDragEnd` and `onDragCancel` end it.

  The keyboard drag goes through the same handlers.

- [ ] **Step 1: Write the failing tests.**
  - Update `CardFace.test.tsx`: `live="live"` renders the live outline class, `live="denied"` renders the rejected outline, and neither renders `' is '` text.
  - Create `e2e/live.spec.ts`. Its fixture: `signUp`, create a team and board, then a second context `signUp` and `inviteAndJoin(..., 'member', ...)`, as in `realtime.spec.ts`.

```ts
test('opening Add card in one window shows a skeleton in the other, replaced by the card', ...)
//  A opens To do > Add card; B: region 'To do' getByTestId('live-skeleton') toHaveText('Live Owner is adding a card');
//  A submits 'Skeleton card'; B: skeleton count 0 and button 'Skeleton card' visible.
test('dragging a card shows "moving this" on the other side', ...)
//  A: mouse.down on card + move 10px (drag active, not dropped); B: live-tag 'Live Owner is moving this';
//  A drags on into Done and releases; B: tag gone and the card is in region 'Done'.
test('a closed window does not leave a stuck skeleton', ...)
//  A opens Add card; B sees skeleton; A page.close(); B: skeleton count 0 within 10_000 ms.
test('a card button keeps its accessible name while tagged', ...)
//  while B shows A's moving tag: B getByRole('button', { name: 'Skeleton card', exact: true }) still resolves.
```

  - All tests in `live.spec.ts` share one fixture inside `test.describe.serial`, or each creates its own team; no test may depend on another's leftovers implicitly.

- [ ] **Step 2: Run them**

Run: `npm run test:unit -- CardFace && npx playwright test e2e/live.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** the components, the placement and the senders listed above.

- [ ] **Step 4: Run the full suites**

Run: `npm run lint && npm run typecheck && npm run test:unit && npm run test:e2e`
Expected: PASS, including `a11y.spec.ts`, `board.spec.ts` and `card.spec.ts`.

- [ ] **Step 5: Commit**

```bash
git add web/src/live web/src/boards web/e2e/live.spec.ts
git commit -m "feat(web): live tags and skeletons for card and column actions"
```

---

### Task 6: Live signals in the card dialog (edit, comment, upload)

**Files:**
- Modify: `web/src/cards/CardDialog.tsx`, `web/src/cards/Comments.tsx`, `web/src/cards/Attachments.tsx`
- Modify: `web/e2e/forbidden.spec.ts` (line 63: the `feed` locator must skip LIVE rows, e.g. filter rows whose status is not `LIVE`)
- Test: `web/e2e/live.spec.ts` (add tests)

**Interfaces:**
- Consumes `useLiveAction`, `useLiveSignals`, `useLiveMe`, `typingOn` and `uploadingOn`. `CardDialog` renders inside `BoardView`'s provider. Confirm this: it is rendered from `BoardView` at line 556.
- **Senders.**
  - `CardForm` runs `card.edit` with target `{ cardId, title: card.title }`. It starts on the first change to title or description, and ends when the save settles (success **or** error), on Close, and on unmount.
  - `Comments` runs `card.comment` with `idleMs: COMMENT_IDLE_MS`, target `{ cardId, title }` (pass `cardTitle` as a new prop from `CardForm`). Every keystroke calls `touch()`. The action ends on submit, and on the body becoming empty.
  - `Attachments` runs `card.upload` with target `{ cardId }`. It starts in `onPick` before `upload.mutate`, and ends in the mutation's `onSettled`.
- **Display.**
  - `Comments` renders `<p data-testid="live-typing">{labels.join(', ')} {labels.length > 1 ? 'are' : 'is'} typing…</p>` above the list when `typingOn` is non-empty.
  - `Attachments` renders the same pattern with "uploading a file…".

- [ ] **Step 1: Add the failing e2e tests**

```ts
test('typing a comment shows on the card and in the open dialog elsewhere', ...)
//  both open the card; A types 'hel' in 'Add a comment'; B: dialog getByTestId('live-typing') 'Live Owner is typing…';
//  B closes dialog: card's live-tag 'Live Owner is typing a comment'; A waits 6 s idle → B tag gone (idle end, not expiry: assert gone before 8 s after last keystroke).
test('editing the title shows "editing" on the card', ...)
test('a window closed mid-typing clears the tag', ...)
//  A types in 'Add a comment'; B sees the tag; A page.close(); B: tag gone within 2 s (pagehide end), and in any case within 10 s.
```

- [ ] **Step 2: Run them**

Run: `npx playwright test e2e/live.spec.ts`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement** the senders and the display.

- [ ] **Step 4: Run the full suites**

Run: `npm run lint && npm run typecheck && npm run test:unit && npm run test:e2e`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/cards web/e2e/live.spec.ts
git commit -m "feat(web): live editing, typing and upload signals in the card dialog"
```

---

### Task 7: Presence row and LIVE departures

**Files:**
- Create: `web/src/live/PresenceRow.tsx`, `web/src/live/useBoardGhosts.ts`
- Modify: `web/src/boards/BoardPage.tsx` (header), `web/src/live/BoardLiveProvider.tsx` (announcer), `web/src/shell/Rail.tsx`, `web/src/shell/RailDrawer.tsx` (if it renders `ActivityFeed` separately), `web/src/boards/ActivityFeed.tsx`
- Test: `web/e2e/live.spec.ts` (add tests)

**Interfaces:**
- Consumes `usePresence`, `presenceAvatars`, `useLiveSignals`, `liveEntries`, `deniedAnnouncements` and `board_ghosts`.
- Produces:
  - `useBoardGhosts(boardId: string): string[]`. It wraps `supabase.rpc('board_ghosts', { p_board_id })` in `useQuery` with key `['board-ghosts', boardId]` and `staleTime: 5 * 60_000`.
  - `PresenceRow({ boardId })`. It renders `<ul aria-label="On this board">` with up to `MAX_AVATARS` initials avatars. Each has `title` and an accessible name: `{name}`, `{name} ×{count}`, `You`, or `{name} (ghost)`. A `+{more}` item follows when needed. It sits in the board header row after the title, within the DESIGN.md sign world.
- **`ActivityFeed`.** It reads `useLiveSignals(boardId)` and passes `liveEntries(..., exists)` as its `live` rows. `exists` checks the target against `useCards`/`useColumns` for the board. `Rail` keeps passing only `boardId` and `teamId`.
- **Announcements.** `BoardLiveProvider` (not the feed, which is absent when the rail is hidden) announces `deniedAnnouncements` through one visually hidden `role="status"` region. It is the single announcer, so the DENIED flash is announced once per tab.
- **Anon count.** Anonymous visitors cannot track presence (Task 1 policy), so the spec's optional "+N watching" is dropped, as spec §5 allows. PresenceRow shows signed-in people and ghosts only.

- [ ] **Step 1: Add the failing e2e tests**

```ts
test('both people appear on the board', ...)      // B: getByRole('list', { name: 'On this board' }) contains 'You' and 'Live Owner'
test('a live action shows as a LIVE departure', ...) // A opens Add card; B: complementary 'Activity' toContainText('Live Owner is adding a card') and 'LIVE'
test('the demo board shows the ghosts', ...)       // demoLogin(page, 'Bob (member)'); list 'On this board' contains 'Dan (ghost)' and 'Olena (ghost)'
```

- [ ] **Step 2: Run them**

Run: `npx playwright test e2e/live.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** `useBoardGhosts`, `PresenceRow`, the feed wiring and the announcer.

- [ ] **Step 4: Run the full suites**

Run: `npm run lint && npm run typecheck && npm run test:unit && npm run test:e2e`
Expected: PASS, with axe clean in both themes on the board page.

- [ ] **Step 5: Commit**

```bash
git add web/src/live web/src/boards web/src/shell web/e2e/live.spec.ts
git commit -m "feat(web): presence row, ghost roster and LIVE departures"
```

---

### Task 7b: Live view for signed-out visitors on a public board

**Files:**
- Modify: `web/src/public/PublicBoardPage.tsx`
- Test: `web/e2e/public-board.spec.ts` (add tests)

**Interfaces:**
- Consumes `BoardLiveProvider` with `receiveOnly`, `useLiveSignals`, `useLiveMe`, `cardTag`, `columnTag`, `addingCards`, `addingColumns`, `LiveTag`, `LiveSkeleton` and `PresenceRow`.
- `PublicBoardView` wraps its content in `<BoardLiveProvider boardId={board.id} receiveOnly>`. This gives it the Postgres Changes invalidation, so cards now update live for signed-out visitors too, plus the signals. It never tracks or sends; anon cannot (Task 1).
- It renders, the same way as Task 5 and Task 7:
  - `LiveTag` after each card `<button>` inside its `<li>` (keep-list unchanged);
  - the column tag under the header bar;
  - `LiveSkeleton` rows for `addingCards` and `addingColumns`;
  - `PresenceRow` after the `<h1>`: ghosts and signed-in people only.

- [ ] **Step 1: Add the failing e2e tests** to `public-board.spec.ts`:

```ts
test('a signed-out visitor sees a member start adding a card, then the card', ...)
//  owner publishes a board; anon context opens the public link; owner opens Add card in To do;
//  anon: region 'To do' getByTestId('live-skeleton') 'Live Owner is adding a card'; owner submits; anon sees the card without reload.
test('a signed-out visitor on the demo public board sees the ghosts', ...)
//  anon opens the demo Public Roadmap (via the helper the existing public-board tests use);
//  getByRole('list', { name: 'On this board' }) contains 'Dan (ghost)' and 'Olena (ghost)'.
```

- [ ] **Step 2: Run them**

Run: `npx playwright test e2e/public-board.spec.ts`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement** the wiring above.

- [ ] **Step 4: Run the full suites**

Run: `npm run lint && npm run typecheck && npm run test:unit && npm run test:e2e`
Expected: PASS, with axe clean on the public board.

- [ ] **Step 5: Commit**

```bash
git add web/src/public/PublicBoardPage.tsx web/e2e/public-board.spec.ts
git commit -m "feat(web): live signals and updates for signed-out visitors on public boards"
```

---

### Task 8: Result animations

**Files:**
- Create: `web/src/live/changes.ts`, `web/src/live/changes.test.ts`, `web/src/live/useResultMotion.ts`
- Modify: `web/src/boards/BoardPage.tsx`, `web/src/boards/ColumnView.tsx`, `web/src/boards/CardTile.tsx`, `web/src/cards/Comments.tsx`, `web/src/boards/api.ts` (mark own ids), `web/src/index.css` (keyframes, if the CSS route is used)

**Interfaces:**
- Produces:

```ts
// changes.ts (pure)
export type CardChange = { id: string; kind: 'moved' | 'created' | 'retitled' | 'deleted' }
export function remoteChanges(prev: Card[], next: Card[], own: ReadonlySet<string>): CardChange[]
export type ColumnChange = { id: string; kind: 'moved' | 'deleted' }
export function remoteColumnChanges(prev: Column[], next: Column[], own: ReadonlySet<string>): ColumnChange[]
// useResultMotion.ts
export function markOwn(boardId: string, cardId: string): void            // remembered for 5 s
export function useCardMotion(boardId: string, cards: Card[] | undefined): ReadonlyMap<string, CardChange['kind']>
```

- **Own ids.** `markOwn` is called:
  - in `useBoardMutations` `move` `onMutate`;
  - in the `ColumnView` `add` `onSuccess`, with the returned id. `createCard` returns the inserted row through `expectRows`; extend the select to include `id` if it does not already;
  - in the `CardDialog` save and delete paths.
- **Technique.** It is the builder's choice (FLIP with the Web Animations API, or CSS classes), within the spec 4.3 table:
  - moved: slide;
  - created: split-flap;
  - retitled: title flap;
  - deleted: fade and collapse;
  - comment added: fade and slide in;
  - column moved: slide; column deleted: fade and collapse (`useColumnMotion`, same rules; `markOwn` also on own column drops).

  Every animation is ≤ 300 ms, and none runs under `useMediaQuery('(prefers-reduced-motion: reduce)')`. A drag overlay drop animation already exists; do not double-animate the dragged card in the tab that dropped it.

- [ ] **Step 1: Write the failing unit tests** in `changes.test.ts`:
  - a column change becomes `moved`;
  - a position change within the same column also becomes `moved`;
  - a new id becomes `created`;
  - a missing id becomes `deleted`;
  - a title change becomes `retitled`;
  - an id in `own` gives no entry;
  - an unchanged list gives `[]`;
  - a `prev` of `[]` (first load) gives `[]`: the first load never animates;
  - `remoteColumnChanges`: a position change is `moved`, a missing id is `deleted`, own ids and first load give `[]`.

- [ ] **Step 2: Run them**

Run: `npm run test:unit -- changes`
Expected: FAIL.

- [ ] **Step 3: Implement** `changes.ts`, `useResultMotion.ts` and the animations.

- [ ] **Step 4: Add an e2e reduced-motion check to `live.spec.ts`**
  - Use `page.emulateMedia({ reducedMotion: 'reduce' })` on B.
  - A adds a card.
  - Assert B's new card has no running animations: `document.getAnimations().length === 0` after it appears.

- [ ] **Step 5: Run the full suites**

Run: `npm run lint && npm run typecheck && npm run test:unit && npm run test:e2e`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add web/src web/e2e/live.spec.ts
git commit -m "feat(web): small animations when others' changes land"
```

---

### Task 9: Ghosts announce, wait, then act

**Files:**
- Modify: `supabase/functions/ghost-tick/index.ts`
- Modify: `web/tests/integration/demo-world.test.ts` (add the announce tests to the existing `describe('ghost-tick')`)
- Modify: `docs/superpowers/specs/2026-12-14-team-kanban-rls-playground-design.md` (§9 budget table: ghost calls `~43k/month`, plus a Realtime messages row with the current free quota, confirmed from Supabase's pricing page at implementation time)

**Interfaces:**
- Consumes the `LiveMessage` JSON shape from Task 3. Deno cannot import `web/src`, so redeclare the type locally with a comment pointing at `web/src/live/protocol.ts`. The integration test validates every received payload with the real `parseLiveMessage`.
- **Broadcast.** Ghost messages go out with `POST ${SUPABASE_URL}/realtime/v1/api/broadcast`:
  - headers `apikey: anonKey`, `Authorization: Bearer <ghost access_token>` and `Content-Type: application/json`;
  - body `{ messages: [{ topic: 'board:<board_id>', event: 'live', payload, private: true }] }`.

  The call is awaited for ordering. A non-2xx result is logged with `console.warn` and otherwise ignored.
- **Actor.** `{ userId, name: <ghost profile display_name>, clientId: 'ghost:<ghost>', tabId: 'ghost:<ghost>', ghost: true }`.
- **Delays** (ms, uniform):
  - `move` and `attempt_move`: 3000–5000;
  - `edit_title` and `attempt_edit`: 4000–7000;
  - `create`: 4000–7000;
  - `comment`: 6000–10000.

  While waiting, send a `beat` every `3000` ms.
- **Test overrides.** Optional request-body fields, both validated, anything invalid gives `400 bad_request`:
  - `delay_ms`: an integer from 0 to 10000, replaces the random delay;
  - `board_id`: a uuid; the target is chosen only from that board, which must be in the ghost's `loadWorld` (else 400).
- **Status codes.** The broadcast endpoint answers `202` even when RLS refuses the message, so the function cannot detect a denied send. Only receive-side tests prove delivery.
- **Action → message mapping:**

| Action | Kind | Target |
|---|---|---|
| `create` | `card.add` | `{ columnId }` |
| `move`, `attempt_move` | `card.move` | `{ cardId, title }` |
| `comment` | `card.comment` | `{ cardId, title }` |
| `edit_title`, `attempt_edit` | `card.edit` | `{ cardId, title }` |
| `edit_title` with no own card (falls back to create) | `card.add` | `{ columnId }` |

- **Outcome → final phase:**
  - `done` and `skipped` after an announcement end with `end`;
  - `denied` ends with `denied`;
  - a thrown error sends `end` in `finally`, best effort.
- **Order.** The target is chosen before announcing (refactor each `case` into "pick target" then "write"). Nothing is announced when the outcome is `skipped` before a target exists.

- [ ] **Step 1: Write the failing integration tests** in `demo-world.test.ts`.
  - Subscribe as `demoClient('bob')` to a private channel for each **Acme** board (Bob cannot join Eve's board; the join would fail). Register the presence-free broadcast binding before subscribing and await `SUBSCRIBED`.
  - Pass `delay_ms: 0` in every existing `invokeCron('ghost-tick', …)` call in this file, so the old tests stay fast.
  - Give each new test the house `60_000` timeout. Collect `{ phase, kind, sid, at }`, and run each payload through `parseLiveMessage` from `../../src/live/protocol`, expecting non-null.

```ts
it('announces a comment before it lands, then ends the signal', ...)
//  invokeCron('ghost-tick', { ghost: 'dan', action: 'comment', delay_ms: 1500 }) → 200 done
//  messages for one sid: first 'start' (kind 'card.comment'), last 'end'; when 'start' arrives the comment row does not exist yet
//  (query it from the broadcast callback); after the call it does. No cross-clock timestamp comparison.
it("ends Olena's attempt with denied", ...)
//  { ghost: 'olena', action: 'attempt_edit', delay_ms: 500 } → 200 denied; same sid: 'start' then 'denied'
it('beats while it waits', ...)
//  { ghost: 'dan', action: 'move', delay_ms: 7000 } → at least 2 'beat' messages for the sid
it('rejects a bad delay', ...)
//  { ghost: 'dan', action: 'move', delay_ms: 20000 } → 400 bad_request; { delay_ms: 'x' } → 400
```

- [ ] **Step 2: Run them**

Run: `npm run test:integration -- demo-world`
Expected: the new tests FAIL, and the existing ghost-tick tests still PASS.

- [ ] **Step 3: Implement it in `ghost-tick/index.ts`.** Keep the existing guarantees:
  - anon key only;
  - sign-out in `finally`;
  - `rls_violation` → 500;
  - `TargetGone` → `skipped`.

  Update the header comment to describe announce → wait → act.

- [ ] **Step 4: Run the integration suites and check the timing**

Run: `../scripts/functions-env.sh && npm run test:integration && (cd .. && docker run --rm -v "$PWD:/app" -w /app denoland/deno:2.9.9 bash scripts/check-functions.sh)`
Expected: PASS. One full tick with the maximum delay finishes in under 20 s, well inside the 30 s `pg_net` timeout. The test asserts this with `delay_ms: 10000` measuring wall time.

- [ ] **Step 5: Update the main spec's §9 budget table**, with the confirmed Realtime quotas.

- [ ] **Step 6: Commit**

```bash
git add supabase/functions/ghost-tick/index.ts web/tests/integration/demo-world.test.ts docs/superpowers/specs/2026-12-14-team-kanban-rls-playground-design.md
git commit -m "feat(ghosts): announce, wait, then act; Olena's attempts end with denied"
```

---

### Task 10: Ghost flow end to end on the demo board

**Files:**
- Modify: `web/e2e/admin.ts` (export `loadEnv`)
- Test: `web/e2e/live.spec.ts` (add a test)

**Interfaces:**
- Consumes everything above. This task adds no product code unless the test exposes a defect, and any fix belongs to the task that owns the code.

- [ ] **Step 1: Write the e2e test**
  - Sign in with `demoLogin(page, 'Bob (member)')`.
  - Export `loadEnv` from `web/e2e/admin.ts` (Playwright loads no env file itself) and read `CRON_SECRET`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from it.
  - Read the current board id from Bob's page URL, then `fetch` `${url}/functions/v1/ghost-tick` with headers `apikey` and `x-cron-secret`, body `{ ghost: 'olena', action: 'attempt_edit', delay_ms: 3000, board_id }`, so the target is on the board Bob is looking at.
  - Assert:
    - a `live-tag` with text matching `/^Olena is editing/` appears;
    - then a `live-tag` `Olena: DENIED` appears;
    - the Activity feed shows `Olena tried to edit a card — denied by RLS`;
    - the tag is gone within 4 s after that.

- [ ] **Step 2: Run it**

Run: `npx playwright test e2e/live.spec.ts -g "Olena"`
Expected: PASS. If it fails, fix the defect in the owning task's files and re-run that task's verification.

- [ ] **Step 3: Run everything**

Run: `npm run lint && npm run typecheck && npm run test:unit && npm run test:integration && npm run test:e2e && (cd .. && supabase test db)`
Expected: all PASS.

- [ ] **Step 4: Commit**

```bash
git add web/e2e/live.spec.ts
git commit -m "test(e2e): ghost attempt is announced, denied by RLS and cleared"
```
