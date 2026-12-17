import { useId } from 'react'
import { GhostIcon, UserIcon } from '../ui/icons'
import { RAIL_HEADING } from '../ui/railHeading'
import { avatarLabel, MAX_PRESENCE_ROWS, presenceAvatars } from './presence'
import { useLiveMe, usePresenceState } from './store'
import { useBoardGhosts } from './useBoardGhosts'

// Renders in the rail, outside BoardLiveProvider, so it reads presence from the live store.
export function PresenceList({ boardId }: { boardId: string }) {
  const headingId = useId()
  const presence = usePresenceState(boardId)
  const ghosts = useBoardGhosts(boardId)
  const me = useLiveMe()
  const { shown, more } = presenceAvatars(presence, ghosts, me, MAX_PRESENCE_ROWS)
  if (shown.length === 0) return null
  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <h2 id={headingId} className={RAIL_HEADING}>
        On this board
      </h2>
      <ul aria-label="On this board" className="space-y-1">
        {shown.map((a) => (
          <li key={a.key} aria-label={avatarLabel(a)} className="flex items-center gap-2 text-sm text-ink">
            {a.ghost ? <GhostIcon /> : <UserIcon />}
            {a.self ? (
              <span>You</span>
            ) : a.ghost ? (
              <span>
                {a.name} <span className="text-muted">ghost</span>
              </span>
            ) : (
              <span>{a.count > 1 ? `${a.name} ×${a.count}` : a.name}</span>
            )}
          </li>
        ))}
      </ul>
      {more > 0 && <p className="text-sm text-muted">and {more} more</p>}
    </section>
  )
}
