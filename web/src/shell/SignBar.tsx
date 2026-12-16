import type { Ref } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { isDemoUser } from '../demo/session'
import { supabase } from '../lib/supabase'
import { AccountMenu } from './AccountMenu'
import { DemoSwitcher } from './DemoSwitcher'
import { IdentityChip } from './IdentityChip'
import { RouteTrail } from './RouteTrail'
import { ThemeToggle } from './ThemeToggle'
import { useMediaQuery } from './useMediaQuery'

const markClass = 'flex shrink-0 items-center gap-2 font-sign text-xl font-bold uppercase tracking-wide'

const mark = (
  <>
    {/* The K is generated content, so it is not visible text that must appear in the button's name. */}
    <span
      aria-hidden="true"
      className="flex size-8 items-center justify-center bg-signbar-accent text-signbar-on-accent before:content-['K']"
    />
    <span className="sr-only lg:not-sr-only">Team Kanban</span>
  </>
)

export function SignBar({
  onOpenSidePanel,
  sidePanelRef,
  panel,
}: {
  onOpenSidePanel?: () => void
  sidePanelRef?: Ref<HTMLButtonElement>
  panel: boolean
}) {
  const { user } = useAuth()
  const roomy = useMediaQuery('(min-width: 640px)')
  return (
    <header className="shrink-0 bg-signbar text-signbar-ink">
    <div className="flex h-16 items-center gap-2 px-3 sm:gap-4 sm:px-4">
      {isDemoUser(user) ? (
        <button type="button" aria-label="Team Kanban: log out and return to the start" onClick={() => void supabase.auth.signOut({ scope: 'local' })} className={markClass}>
          {mark}
        </button>
      ) : (
        <Link to="/teams" className={markClass}>
          {mark}
        </Link>
      )}
      <div className="flex min-w-0 flex-1 items-center">{roomy && <RouteTrail />}</div>
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <IdentityChip />
        {onOpenSidePanel && (
          <button
            ref={sidePanelRef}
            type="button"
            aria-label={panel ? 'RLS & activity' : 'Activity'}
            onClick={onOpenSidePanel}
            className="inline-flex min-h-6 items-center px-1 font-sign text-sm font-semibold uppercase tracking-wider text-signbar-ink"
          >
            <span aria-hidden="true">
              {panel ? 'RLS' : 'Activity'}
              <span className="hidden sm:inline">{panel ? ' & activity' : ''}</span>
            </span>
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
