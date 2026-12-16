import { Link, useLocation } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { AccountMenu } from '../shell/AccountMenu'
import { ThemeToggle } from '../shell/ThemeToggle'

export function PublicSignBar() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  return (
    <header className="shrink-0 bg-signbar text-signbar-ink">
      <div className="flex h-16 items-center gap-2 px-3 sm:gap-4 sm:px-4">
        <Link to="/" className="flex shrink-0 items-center gap-2 font-sign text-xl font-bold uppercase tracking-wide">
          <span aria-hidden="true" className="flex size-8 items-center justify-center bg-signbar-accent text-signbar-on-accent">
            K
          </span>
          <span>Team Kanban</span>
        </Link>
        <div className="flex min-w-0 flex-1 items-center" />
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <ThemeToggle />
          {user ? (
            <AccountMenu />
          ) : (
            <Link
              to={`/login?next=${encodeURIComponent(pathname)}`}
              className="inline-flex min-h-6 items-center px-1 font-sign text-sm font-semibold uppercase tracking-wider text-signbar-ink"
            >
              Log in
            </Link>
          )}
        </div>
      </div>
    </header>
  )
}
