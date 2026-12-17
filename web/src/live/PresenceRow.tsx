import { GhostIcon, UserIcon } from '../ui/icons'
import { PresenceChip as Chip } from './PresenceChip'
import { avatarLabel as label, chipBorder, presenceAvatars } from './presence'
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
          <Chip name={label(a)} className={chipBorder(a)}>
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
