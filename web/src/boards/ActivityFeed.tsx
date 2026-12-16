import { RAIL_HEADING } from '../ui/railHeading'
import { useEffect, useState } from 'react'
import { describeActivity } from '../lib/activity'
import { useMembers } from '../teams/api'
import { liveEntries } from '../live/signals'
import { useLiveMe, useLiveSignals } from '../live/store'
import { useActivity, useCards, useColumns } from './api'
import { DepartureRow } from './DepartureRow'
import { departureTime, entryStatus, FEED_PAGE } from './departures'

export function ActivityFeed({ boardId, teamId }: { boardId: string; teamId: string }) {
  const activity = useActivity(boardId)
  const members = useMembers(teamId)
  const columns = useColumns(boardId)
  const cards = useCards(boardId)
  const signals = useLiveSignals(boardId)
  const me = useLiveMe()
  const live = liveEntries(
    signals,
    me,
    (t) =>
      (t.cardId === undefined || (cards.data?.some((c) => c.id === t.cardId) ?? false)) &&
      (t.columnId === undefined || (columns.data?.some((c) => c.id === t.columnId) ?? false)),
  )
  const [shown, setShown] = useState(FEED_PAGE)
  const names = new Map(members.data?.map((m) => [m.user_id, m.profile?.display_name ?? 'Unknown']))
  const columnNames = new Map(columns.data?.map((c) => [c.id, c.name]))
  const entries = activity.data ?? []
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(id)
  }, [])

  return (
    <aside aria-label="Activity" className="min-w-0 space-y-2 font-body text-sm text-ink">
      <h2 className={RAIL_HEADING}>Departures · Activity</h2>
      <ul>
        {live.map((l) => (
          <DepartureRow key={l.id} time="NOW" text={`${l.actorName} ${l.text}`} status="LIVE" />
        ))}
        {entries.slice(0, shown).map((entry) => {
          const actor = entry.actor_id === null ? 'System' : (names.get(entry.actor_id) ?? 'Former member')
          return (
            <DepartureRow
              key={entry.id}
              time={departureTime(entry.created_at, now)}
              dateTime={entry.created_at}
              text={describeActivity(entry, actor, (id) => columnNames.get(id))}
              status={entryStatus(entry)}
            />
          )
        })}
      </ul>
      {entries.length > shown && (
        <button
          type="button"
          onClick={() => setShown((n) => n + FEED_PAGE)}
          className="font-sign text-sm font-semibold uppercase tracking-wide text-accent-ink underline"
        >
          Show more
        </button>
      )}
    </aside>
  )
}
