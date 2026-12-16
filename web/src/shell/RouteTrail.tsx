import { Link, useLocation } from 'react-router'
import { useBoard } from '../boards/api'
import { useTeam } from '../teams/api'
import { useCurrentRoute } from './useCurrentRoute'
import { ArrowLeftIcon, ArrowRightIcon } from '../ui/icons'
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
        <Link to={back.to} aria-label={`Back to ${back.name}`} className="inline-flex min-h-6 shrink-0 items-center px-1 text-signbar-accent-ink hover:text-signbar-ink">
          <ArrowLeftIcon size={26} />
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
          <ArrowRightIcon size={26} className="shrink-0 text-signbar-accent-ink" />
          <span aria-current="page" className={`${SEGMENT} text-signbar-ink`}>
            Settings
          </span>
        </>
      )}
      {boardId && board.data && (
        <>
          <ArrowRightIcon size={26} className="shrink-0 text-signbar-accent-ink" />
          <span aria-current="page" title={board.data.name} className={`${SEGMENT} text-signbar-ink`}>
            {board.data.name}
          </span>
        </>
      )}
    </nav>
  )
}
