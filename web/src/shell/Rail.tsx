import type { Ref } from 'react'
import { ActivityFeed } from '../boards/ActivityFeed'
import { PresenceList } from '../live/PresenceList'
import { RlsPanel } from '../demo/RlsPanel'
import { CrossIcon } from '../ui/icons'

export function Rail({
  panel,
  boardId,
  teamId,
  variant = 'rail',
  onHide,
  hideRef,
}: {
  panel: boolean
  boardId: string | null
  teamId: string | null
  variant?: 'rail' | 'sheet'
  onHide?: () => void
  hideRef?: Ref<HTMLButtonElement>
}) {
  const activity = boardId !== null && teamId !== null
  if (!panel && !activity) return null
  return (
    <div
      className={`flex flex-col gap-4 overflow-y-auto bg-surface p-3 ${
        variant === 'rail' ? 'w-[380px] shrink-0 border-l border-line' : 'min-h-0 w-full flex-1'
      }`}
    >
      {onHide && variant === 'rail' && (
        <button
          ref={hideRef}
          type="button"
          aria-label="Hide side panel"
          onClick={onHide}
          className="-mb-2 inline-flex size-8 shrink-0 items-center justify-center self-end text-ink"
        >
          <CrossIcon />
        </button>
      )}
      {panel && <RlsPanel />}
      {boardId !== null && <PresenceList boardId={boardId} />}
      {activity && <ActivityFeed boardId={boardId} teamId={teamId} />}
    </div>
  )
}
