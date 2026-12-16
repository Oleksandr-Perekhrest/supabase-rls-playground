import { Link, useLocation } from 'react-router'
import { useBoard } from '../boards/api'
import { useTeam } from '../teams/api'
import { useCurrentRoute } from './useCurrentRoute'

const SEGMENT = 'min-w-0 max-w-[16rem] truncate'

export function RouteTrail() {
  const { teamId, boardId } = useCurrentRoute()
  const { pathname } = useLocation()
  const team = useTeam(teamId)
  const board = useBoard(boardId)
  const teamName = team.data?.name
  if (!teamId || !teamName) return null

  const onSettings = pathname.endsWith('/settings')
  const teamIsCurrent = !boardId && !onSettings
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
