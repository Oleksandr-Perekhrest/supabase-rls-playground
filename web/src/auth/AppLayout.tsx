import { Outlet } from 'react-router'
import { ProfileMenu } from './ProfileMenu'

export function AppLayout() {
  return (
    <>
      <header className="flex items-center justify-between border-b border-gray-200 px-6 py-3">
        <span className="font-semibold">Team Kanban</span>
        <ProfileMenu />
      </header>
      <Outlet />
    </>
  )
}
