import { useEffect, useRef, useState } from 'react'
import { Outlet } from 'react-router'
import { usePanelPinned, useRailHidden } from '../demo/prefs'
import { isDemoUser } from '../demo/session'
import { Rail } from '../shell/Rail'
import { RailDrawer } from '../shell/RailDrawer'
import { RlsStrip } from '../shell/RlsStrip'
import { SidePanelTab } from '../shell/SidePanelTab'
import { SignBar } from '../shell/SignBar'
import { useCurrentRoute } from '../shell/useCurrentRoute'
import { useMediaQuery } from '../shell/useMediaQuery'
import { useAuth } from './useAuth'

export function AppLayout() {
  const { user } = useAuth()
  const [pinned] = usePanelPinned()
  const { teamId, boardId } = useCurrentRoute()
  const wide = useMediaQuery('(min-width: 1024px)')
  const [railHidden, setRailHidden] = useRailHidden()
  // Focus follows a user toggle only: never on mount or reload.
  const focusAfterToggle = useRef(false)
  const hideButton = useRef<HTMLButtonElement>(null)
  const openButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!focusAfterToggle.current) return
    focusAfterToggle.current = false
    ;(railHidden ? openButton : hideButton).current?.focus()
  }, [railHidden])
  const toggleRail = (hidden: boolean) => {
    focusAfterToggle.current = true
    setRailHidden(hidden)
  }
  const [drawerOpen, setDrawerOpen] = useState(false)
  // A drawer left open across a resize must not reopen when the screen narrows again.
  if (wide && drawerOpen) setDrawerOpen(false)
  const panel = isDemoUser(user) || pinned
  const hasRail = panel || (boardId !== null && teamId !== null)
  return (
    <div className="flex h-dvh flex-col bg-ground text-ink">
      <SignBar />
      {!wide && panel && <RlsStrip onOpen={() => setDrawerOpen(true)} />}
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-auto">
          <Outlet />
        </div>
        {wide && !railHidden && (
          <Rail panel={panel} boardId={boardId} teamId={teamId} onHide={() => toggleRail(true)} hideRef={hideButton} />
        )}
      </div>
      {hasRail && (!wide || railHidden) && (
        <SidePanelTab
          boardId={boardId}
          tabRef={openButton}
          onOpen={wide ? () => toggleRail(false) : () => setDrawerOpen(true)}
        />
      )}
      {!wide && hasRail && (
        <RailDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} panel={panel} boardId={boardId} teamId={teamId} />
      )}
    </div>
  )
}
