import { matchPath, useLocation } from 'react-router'
import { useBoard } from '../boards/api'

/** Runs in a parent route (AppLayout), so it matches the pathname instead of using useParams. */
export function useCurrentRoute(): { teamId: string | null; boardId: string | null } {
  const { pathname } = useLocation()
  const teamMatch =
    matchPath('/teams/:teamId', pathname) ?? matchPath('/teams/:teamId/settings', pathname)
  const boardId = matchPath('/boards/:boardId', pathname)?.params.boardId ?? null
  const board = useBoard(boardId)
  return { teamId: teamMatch?.params.teamId ?? board.data?.team_id ?? null, boardId }
}
