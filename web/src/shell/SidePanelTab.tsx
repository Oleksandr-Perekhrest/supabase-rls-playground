import type { Ref } from 'react'
import { useLiveMe, usePresenceState } from '../live/store'
import { othersCount } from '../live/presence'
import { useBoardGhosts } from '../live/useBoardGhosts'
import { ChevronLeftIcon } from '../ui/icons'

export function SidePanelTab({
  boardId,
  onOpen,
  tabRef,
}: {
  boardId: string | null
  onOpen: () => void
  tabRef?: Ref<HTMLButtonElement>
}) {
  const presence = usePresenceState(boardId)
  const ghosts = useBoardGhosts(boardId)
  const me = useLiveMe()
  const others = boardId === null ? 0 : othersCount(presence, ghosts, me)
  const label =
    others > 0 ? `Show side panel, ${others} ${others === 1 ? 'other' : 'others'} on this board` : 'Show side panel'
  return (
    <button
      ref={tabRef}
      type="button"
      aria-label={label}
      title={label}
      onClick={onOpen}
      className="fixed right-0 top-1/2 z-30 flex h-[72px] w-7 -translate-y-1/2 flex-col items-center justify-center gap-1 bg-signbar text-signbar-ink"
    >
      <ChevronLeftIcon />
      {others > 0 && (
        <span aria-hidden="true" className="min-w-5 bg-accent px-1 text-center text-xs font-semibold leading-5 text-on-accent">
          {others}
        </span>
      )}
    </button>
  )
}
