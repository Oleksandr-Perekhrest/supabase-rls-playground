import { useEffect, useState } from 'react'
import { describeActivity } from '../lib/activity'
import { useMembers } from '../teams/api'
import { useActivity, useColumns } from './api'
import { DepartureRow } from './DepartureRow'
import { departureTime, entryStatus, FEED_PAGE, type LiveEntry } from './departures'

export function ActivityFeed({ boardId, teamId, live = [] }: { boardId: string; teamId: string; live?: LiveEntry[] }) {
  const activity = useActivity(boardId)
  const members = useMembers(teamId)
  const columns = useColumns(boardId)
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
      <h2 className="font-sign text-xs font-semibold uppercase tracking-wider text-muted">Departures · Activity</h2>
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
