import { Outlet } from 'react-router'
import { RlsPanel } from '../demo/RlsPanel'
import { usePanelPinned } from '../demo/prefs'
import { isDemoUser } from '../demo/session'
import { ProfileMenu } from './ProfileMenu'
import { useAuth } from './useAuth'

export function AppLayout() {
  const { user } = useAuth()
  const [pinned] = usePanelPinned()
  return (
    <>
      <header className="flex items-center justify-between border-b border-gray-200 px-6 py-3">
        <span className="font-semibold">Team Kanban</span>
        <ProfileMenu />
      </header>
      <div className="flex">
        <div className="min-w-0 flex-1">
          <Outlet />
        </div>
        {(isDemoUser(user) || pinned) && <RlsPanel />}
      </div>
    </>
  )
}
