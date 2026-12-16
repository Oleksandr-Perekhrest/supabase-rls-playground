import { Link, useLocation } from 'react-router'
import { useBoard } from '../boards/api'
import { useTeam } from '../teams/api'
import { useCurrentRoute } from './useCurrentRoute'
import { useMediaQuery } from './useMediaQuery'

const SEGMENT = 'min-w-0 max-w-[16rem] truncate'

export function RouteTrail() {
  const { teamId, boardId } = useCurrentRoute()
  const { pathname } = useLocation()
  const team = useTeam(teamId)
  const board = useBoard(boardId)
  const roomy = useMediaQuery('(min-width: 640px)')
  const teamName = team.data?.name
  if (!teamId || !teamName) return null

  const onSettings = pathname.endsWith('/settings')
  const teamIsCurrent = !boardId && !onSettings
  if (!roomy) {
    // Phone: only the current segment, with a back arrow to its parent.
    const current = onSettings ? 'Settings' : boardId ? board.data?.name : teamName
    const back = teamIsCurrent ? { to: '/teams', name: 'Your teams' } : { to: `/teams/${teamId}`, name: teamName }
    if (!current) return null
    return (
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 font-sign text-lg font-semibold uppercase tracking-wide">
        <Link to={back.to} aria-label={`Back to ${back.name}`} className="shrink-0 px-1 text-signbar-accent hover:text-signbar-ink">
          <span aria-hidden="true">←</span>
        </Link>
        <span aria-current="page" title={current} className={`${SEGMENT} text-signbar-ink`}>
          {current}
        </span>
      </nav>
    )
  }
  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 font-sign text-lg font-semibold uppercase tracking-wide">
      {teamIsCurrent ? (
        <span aria-current="page" title={teamName} className={`${SEGMENT} text-signbar-ink`}>
          {teamName}
        </span>
      ) : (
        <Link to={`/teams/${teamId}`} title={teamName} className={`${SEGMENT} text-signbar-muted hover:text-signbar-ink`}>
          {teamName}
        </Link>
      )}
      {onSettings && (
        <>
          <span aria-hidden="true" className="text-signbar-accent">→</span>
          <span aria-current="page" className={`${SEGMENT} text-signbar-ink`}>
            Settings
          </span>
        </>
      )}
      {boardId && board.data && (
        <>
          <span aria-hidden="true" className="text-signbar-accent">→</span>
          <span aria-current="page" title={board.data.name} className={`${SEGMENT} text-signbar-ink`}>
            {board.data.name}
          </span>
        </>
      )}
    </nav>
  )
}
