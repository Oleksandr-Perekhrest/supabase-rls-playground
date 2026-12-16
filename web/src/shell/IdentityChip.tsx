import { useProfile } from '../auth/useProfile'
import { useMyRole } from '../teams/api'
import { useCurrentRoute } from './useCurrentRoute'

export function IdentityChip() {
  const profile = useProfile()
  const { teamId } = useCurrentRoute()
  const members = useMyRole(teamId)
  const name = profile.data?.display_name
  if (!name) return null
  const role = teamId ? (members ?? 'not a member') : null
  return (
    <div className="flex min-w-0 items-stretch font-sign text-sm font-semibold uppercase tracking-wider">
      <span aria-hidden="true" className="flex w-8 items-center justify-center bg-signbar-accent text-signbar-on-accent">
        {name.charAt(0)}
      </span>
      <span className="flex min-w-0 items-center border border-signbar-line px-2 text-signbar-ink">
        <span className="hidden max-w-[8rem] truncate sm:inline" title={name}>
          {name}
        </span>
        {role && (
          <span className="shrink-0 whitespace-pre text-signbar-muted">
            <span className="hidden sm:inline"> · </span>
            {role}
          </span>
        )}
      </span>
    </div>
  )
}
