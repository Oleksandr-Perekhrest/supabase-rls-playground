import { Link } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { isDemoUser } from '../demo/session'
import { AccountMenu } from './AccountMenu'
import { DemoSwitcher } from './DemoSwitcher'
import { IdentityChip } from './IdentityChip'
import { RouteTrail } from './RouteTrail'
import { ThemeToggle } from './ThemeToggle'

export function SignBar() {
  const { user } = useAuth()
  return (
    <header className="flex h-16 shrink-0 items-center gap-4 bg-signbar px-4 text-signbar-ink">
      <Link to={isDemoUser(user) ? '/demo' : '/teams'} className="flex shrink-0 items-center gap-2 font-sign text-xl font-bold uppercase tracking-wide">
        <span aria-hidden="true" className="flex size-8 items-center justify-center bg-signbar-accent text-signbar-on-accent">
          K
        </span>
        Team Kanban
      </Link>
      <div className="flex min-w-0 flex-1 items-center">
        <RouteTrail />
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <IdentityChip />
        {isDemoUser(user) && <DemoSwitcher />}
        <ThemeToggle />
        <AccountMenu />
      </div>
    </header>
  )
}
