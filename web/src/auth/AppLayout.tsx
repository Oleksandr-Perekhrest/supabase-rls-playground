import { Outlet } from 'react-router'
import { usePanelPinned } from '../demo/prefs'
import { isDemoUser } from '../demo/session'
import { Rail } from '../shell/Rail'
import { SignBar } from '../shell/SignBar'
import { useCurrentRoute } from '../shell/useCurrentRoute'
import { useAuth } from './useAuth'

export function AppLayout() {
  const { user } = useAuth()
  const [pinned] = usePanelPinned()
  const { teamId, boardId } = useCurrentRoute()
  return (
    <div className="flex h-dvh flex-col bg-ground text-ink">
      <SignBar />
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-auto">
          <Outlet />
        </div>
        <Rail panel={isDemoUser(user) || pinned} boardId={boardId} teamId={teamId} />
      </div>
    </div>
  )
}
