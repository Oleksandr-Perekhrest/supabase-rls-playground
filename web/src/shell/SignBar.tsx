import { Link } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { isDemoUser } from '../demo/session'
import { AccountMenu } from './AccountMenu'
import { DemoSwitcher } from './DemoSwitcher'
import { IdentityChip } from './IdentityChip'
import { RouteTrail } from './RouteTrail'
import { ThemeToggle } from './ThemeToggle'
import { useMediaQuery } from './useMediaQuery'

export function SignBar({ onOpenSidePanel, panel }: { onOpenSidePanel?: () => void; panel: boolean }) {
  const { user } = useAuth()
  const roomy = useMediaQuery('(min-width: 640px)')
  return (
    <header className="shrink-0 bg-signbar text-signbar-ink">
    <div className="flex h-16 items-center gap-2 px-3 sm:gap-4 sm:px-4">
      <Link to={isDemoUser(user) ? '/demo' : '/teams'} className="flex shrink-0 items-center gap-2 font-sign text-xl font-bold uppercase tracking-wide">
        <span aria-hidden="true" className="flex size-8 items-center justify-center bg-signbar-accent text-signbar-on-accent">
          K
        </span>
        <span className="sr-only lg:not-sr-only">Team Kanban</span>
      </Link>
      <div className="flex min-w-0 flex-1 items-center">{roomy && <RouteTrail />}</div>
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <IdentityChip />
        {onOpenSidePanel && (
          <button
            type="button"
            aria-label={panel ? 'RLS & activity' : 'Activity'}
            onClick={onOpenSidePanel}
            className="inline-flex min-h-6 items-center px-1 font-sign text-sm font-semibold uppercase tracking-wider text-signbar-ink"
          >
            <span aria-hidden="true">{panel ? 'RLS' : 'Activity'}</span>
            <span aria-hidden="true" className="hidden sm:inline">{panel ? ' & activity' : ''}</span>
          </button>
        )}
        {isDemoUser(user) && <DemoSwitcher />}
        <ThemeToggle />
        <AccountMenu />
      </div>
    </div>
      {!roomy && (
        <div className="px-4 pb-2 empty:hidden">
          <RouteTrail />
        </div>
      )}
    </header>
  )
}
