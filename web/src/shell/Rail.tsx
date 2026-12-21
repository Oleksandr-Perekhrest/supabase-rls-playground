import { ActivityFeed } from '../boards/ActivityFeed'
import { PresenceList } from '../live/PresenceList'
import { RlsPanel } from '../demo/RlsPanel'

export function Rail({
  panel,
  boardId,
  teamId,
  variant = 'rail',
}: {
  panel: boolean
  boardId: string | null
  teamId: string | null
  variant?: 'rail' | 'sheet'
}) {
  const activity = boardId !== null && teamId !== null
  if (!panel && !activity) return null
  return (
    <div
      data-testid="rail"
      className={`flex flex-col gap-4 overflow-y-auto bg-surface p-3 ${
        variant === 'rail' ? 'w-[380px] shrink-0 border-l border-line' : 'min-h-0 w-full flex-1'
      }`}
    >
      {panel && <RlsPanel />}
      {boardId !== null && <PresenceList boardId={boardId} />}
      {activity && <ActivityFeed boardId={boardId} teamId={teamId} />}
    </div>
  )
}
