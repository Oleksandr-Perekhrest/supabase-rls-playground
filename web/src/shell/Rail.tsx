import { ActivityFeed } from '../boards/ActivityFeed'
import { RlsPanel } from '../demo/RlsPanel'

export function Rail({ panel, boardId, teamId }: { panel: boolean; boardId: string | null; teamId: string | null }) {
  const activity = boardId !== null && teamId !== null
  if (!panel && !activity) return null
  return (
    <div className="flex w-[380px] shrink-0 flex-col gap-4 overflow-y-auto border-l border-line bg-surface p-3">
      {panel && <RlsPanel />}
      {activity && <ActivityFeed boardId={boardId} teamId={teamId} />}
    </div>
  )
}
