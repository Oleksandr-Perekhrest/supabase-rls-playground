import { useId, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDownIcon, DotsIcon, GhostIcon, UserIcon } from '../ui/icons'
import { RAIL_HEADING } from '../ui/railHeading'
import { PresenceChip } from './PresenceChip'
import { avatarLabel, CHIP_PX, chipBorder, fitChips, presenceAvatars } from './presence'
import { useLiveMe, usePresenceState } from './store'
import { useBoardGhosts } from './useBoardGhosts'

const GAP_PX = 4 // gap-1

/**
 * One line in the side panel: "On board:" and an icon per person or ghost, the name in a tooltip.
 * Whoever does not fit hides behind a "…" button; pressing it wraps everyone onto the next lines.
 * Renders in the rail, outside BoardLiveProvider, so it reads presence from the live store.
 */
export function PresenceList({ boardId }: { boardId: string }) {
  const headingId = useId()
  const listId = useId()
  const presence = usePresenceState(boardId)
  const ghosts = useBoardGhosts(boardId)
  const me = useLiveMe()
  const { shown: everyone } = presenceAvatars(presence, ghosts, me, Infinity)
  const [expanded, setExpanded] = useState(false)
  const lineRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState<number | null>(null)
  const hasAnyone = everyone.length > 0
  useLayoutEffect(() => {
    const el = lineRef.current
    if (!el) return
    setWidth(el.clientWidth)
    const observer = new ResizeObserver(() => setWidth(el.clientWidth))
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasAnyone])

  if (!hasAnyone) return null
  // Before the first measure, show everyone: the layout effect corrects it before paint.
  const fit = width === null ? everyone.length : fitChips(everyone.length, width, CHIP_PX, GAP_PX)
  const overflow = fit < everyone.length
  const visible = expanded || !overflow ? everyone : everyone.slice(0, fit)
  const hidden = everyone.length - fit

  return (
    <section aria-labelledby={headingId} className="flex items-start gap-3">
      <h2 id={headingId} className={`${RAIL_HEADING} shrink-0 leading-8`}>
        On board:
      </h2>
      <div ref={lineRef} className="min-w-0 flex-1">
        <ul id={listId} aria-label="On this board" className="flex flex-wrap gap-1">
          {visible.map((a) => (
            <li key={a.key} aria-label={avatarLabel(a)}>
              <PresenceChip name={avatarLabel(a)} className={chipBorder(a)}>
                {a.ghost ? <GhostIcon /> : <UserIcon />}
              </PresenceChip>
            </li>
          ))}
          {overflow && (
            <li>
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={listId}
                aria-label={expanded ? 'Show fewer on this board' : `Show all ${everyone.length} on this board, ${hidden} more`}
                title={expanded ? 'Show fewer' : `${hidden} more`}
                onClick={() => setExpanded(!expanded)}
                className="flex size-8 items-center justify-center border-2 border-line bg-surface text-ink hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                {expanded ? <ChevronDownIcon className="rotate-180" /> : <DotsIcon />}
              </button>
            </li>
          )}
        </ul>
      </div>
    </section>
  )
}
