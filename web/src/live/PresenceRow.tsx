import type { ReactNode } from 'react'
import { GhostIcon, UserIcon } from '../ui/icons'
import { avatarLabel as label, presenceAvatars } from './presence'
import { useBoardGhosts } from './useBoardGhosts'
import { useLiveMe, usePresenceState } from './store'


export function PresenceRow({ boardId }: { boardId: string }) {
  const presence = usePresenceState(boardId)
  const ghosts = useBoardGhosts(boardId)
  const me = useLiveMe()
  const { shown, more } = presenceAvatars(presence, ghosts, me)
  if (shown.length === 0) return null
  return (
    <ul aria-label="On this board" className="flex items-center -space-x-1">
      {shown.map((a) => (
        <li key={a.key} aria-label={label(a)}>
          <Chip
            name={label(a)}
            className={a.self ? 'border-live' : a.ghost ? 'border-dashed border-line' : 'border-line'}
          >
            {a.ghost ? <GhostIcon /> : <UserIcon />}
          </Chip>
        </li>
      ))}
      {more > 0 && (
        <li aria-label={`${more} more`}>
          <Chip name={`${more} more`} className="border-line">{`+${more}`}</Chip>
        </li>
      )}
    </ul>
  )
}

// Focusable, so keyboard and touch users get the name too: the tooltip shows on hover and focus.
function Chip({ name, className, children }: { name: string; className: string; children: ReactNode }) {
  return (
    <span
      role="img"
      aria-label={name}
      tabIndex={0}
      className={`group relative flex size-8 items-center justify-center border-2 bg-surface font-sign text-xs font-bold uppercase tracking-wider text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${className}`}
    >
      <span aria-hidden="true">{children}</span>
      <span
        aria-hidden="true"
        data-testid="presence-tooltip"
        className="pointer-events-none absolute left-1/2 top-full z-20 mt-1 hidden -translate-x-1/2 whitespace-nowrap bg-ink px-2 py-1 font-body text-xs font-normal normal-case tracking-normal text-ground group-hover:block group-focus-visible:block"
      >
        {name}
      </span>
    </span>
  )
}
