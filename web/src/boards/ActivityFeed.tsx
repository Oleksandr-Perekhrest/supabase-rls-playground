import { describeActivity } from '../lib/activity'
import { useMembers } from '../teams/api'
import { useActivity, useColumns } from './api'

function relativeTime(iso: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000))
  if (seconds < 60) return 'just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return `${Math.floor(hours / 24)} d ago`
}

export function ActivityFeed({ boardId, teamId }: { boardId: string; teamId: string }) {
  const activity = useActivity(boardId)
  const members = useMembers(teamId)
  const columns = useColumns(boardId)
  const names = new Map(members.data?.map((m) => [m.user_id, m.profile?.display_name ?? 'Unknown']))
  const columnNames = new Map(columns.data?.map((c) => [c.id, c.name]))

  return (
    <aside aria-label="Activity" className="w-72 shrink-0 space-y-2 rounded border border-gray-200 p-3">
      <h2 className="text-sm font-semibold">Activity</h2>
      <ul className="space-y-2 text-sm">
        {activity.data?.map((entry) => {
          const actor = entry.actor_id === null ? 'System' : (names.get(entry.actor_id) ?? 'Former member')
          return (
            <li key={entry.id}>
              <span>{describeActivity(entry, actor, (id) => columnNames.get(id))}</span>{' '}
              <time dateTime={entry.created_at} className="text-xs text-gray-500">
                {relativeTime(entry.created_at)}
              </time>
            </li>
          )
        })}
      </ul>
    </aside>
  )
}
