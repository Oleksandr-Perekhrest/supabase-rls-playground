import { presenceAvatars, type Avatar } from './presence'
import { useBoardGhosts } from './useBoardGhosts'
import { usePresence } from './BoardLiveProvider'
import { useLiveMe } from './store'

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')

const label = (a: Avatar) => (a.self ? 'You' : a.ghost ? `${a.name} (ghost)` : a.count > 1 ? `${a.name} ×${a.count}` : a.name)

export function PresenceRow({ boardId }: { boardId: string }) {
  const presence = usePresence()
  const ghosts = useBoardGhosts(boardId)
  const me = useLiveMe()
  const { shown, more } = presenceAvatars(presence, ghosts, me)
  if (shown.length === 0) return null
  return (
    <ul aria-label="On this board" className="flex items-center -space-x-1">
      {shown.map((a) => (
        <li
          key={a.key}
          title={label(a)}
          aria-label={label(a)}
          className={`flex size-8 items-center justify-center border-2 bg-surface font-sign text-xs font-bold uppercase tracking-wider text-ink ${
            a.self ? 'border-live' : a.ghost ? 'border-dashed border-line' : 'border-line'
          }`}
        >
          <span aria-hidden="true">{initials(a.name)}</span>
        </li>
      ))}
      {more > 0 && (
        <li className="flex size-8 items-center justify-center border-2 border-line bg-surface font-sign text-xs font-bold text-ink">
          {`+${more}`}
        </li>
      )}
    </ul>
  )
}
