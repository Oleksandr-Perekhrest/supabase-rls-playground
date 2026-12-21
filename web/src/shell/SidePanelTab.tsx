import type { Ref } from 'react'
import { useLiveMe, usePresenceState } from '../live/store'
import { othersCount } from '../live/presence'
import { useBoardGhosts } from '../live/useBoardGhosts'
import { ChevronLeftIcon, ChevronRightIcon } from '../ui/icons'

const PLACEMENT = {
  viewport: 'fixed right-0 top-1/2 z-30',
  rail: 'fixed right-[380px] top-1/2 z-30',
  sheet: 'absolute left-0 top-1/2 z-10',
}

export function SidePanelTab({
  boardId,
  direction,
  onClick,
  tabRef,
  placement,
}: {
  boardId: string | null
  direction: 'open' | 'close'
  onClick: () => void
  tabRef?: Ref<HTMLButtonElement>
  placement: 'viewport' | 'rail' | 'sheet'
}) {
  const presence = usePresenceState(boardId)
  const ghosts = useBoardGhosts(boardId)
  const me = useLiveMe()
  const others = direction === 'open' && boardId !== null ? othersCount(presence, ghosts, me) : 0
  const label =
    direction === 'close'
      ? 'Hide side panel'
      : others > 0
        ? `Show side panel, ${others} ${others === 1 ? 'other' : 'others'} on this board`
        : 'Show side panel'
  return (
    <button
      ref={tabRef}
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      data-autofocus={placement === 'sheet' ? '' : undefined}
      className={`${PLACEMENT[placement]} flex h-[72px] w-7 -translate-y-1/2 flex-col items-center justify-center gap-1 bg-signbar text-signbar-ink`}
    >
      {direction === 'open' ? <ChevronLeftIcon /> : <ChevronRightIcon />}
      {others > 0 && (
        <span aria-hidden="true" className="min-w-5 bg-accent px-1 text-center text-xs font-semibold leading-5 text-on-accent">
          {others}
        </span>
      )}
    </button>
  )
}
