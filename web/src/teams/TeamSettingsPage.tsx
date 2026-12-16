import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { ErrorBanner } from '../components/ErrorBanner'
import { useShowAction } from '../demo/prefs'
import type { Role } from '../lib/types'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { buttonClass, fieldClass, labelClass } from '../ui/styles'
import { inviteLink, useInvites, useMembers, useMyRole, useTeam, useTeamMutations } from './api'

const ROLES: Role[] = ['owner', 'member', 'viewer']

export function TeamSettingsPage() {
  const { teamId = '' } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const team = useTeam(teamId)
  const members = useMembers(teamId)
  const role = useMyRole(teamId)
  const invites = useInvites(teamId)
  const m = useTeamMutations(teamId)
  const showAction = useShowAction()
  const isOwner = showAction(role, 'members.manage')

  const [name, setName] = useState<string | null>(null)
  const [inviteRole, setInviteRole] = useState<'member' | 'viewer'>('member')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const error =
    team.error ?? members.error ?? invites.error ?? m.renameTeam.error ?? m.deleteTeam.error ??
    m.setMemberRole.error ?? m.removeMember.error ?? m.createInvite.error ?? m.revokeInvite.error

  function rename(e: FormEvent) {
    e.preventDefault()
    m.renameTeam.mutate((name ?? team.data?.name ?? '').trim(), { onSuccess: () => setName(null) })
  }

  function leave() {
    if (!user) return
    m.removeMember.mutate(user.id, { onSuccess: () => void navigate('/teams') })
  }

  function deleteTeam() {
    m.deleteTeam.mutate(undefined, { onSuccess: () => void navigate('/teams') })
  }

  if (team.data === null) {
    return <main className="mx-auto max-w-3xl p-6 font-body">Team not found, or you are not a member.</main>
  }

  return (
    <main className="mx-auto max-w-3xl space-y-8 p-6">
      <div>
        <Link className="font-body text-sm font-semibold text-accent-ink underline underline-offset-2" to={`/teams/${teamId}`}>
          {`Back to ${team.data?.name ?? 'team'}`}
        </Link>
        <h1 className="mt-1 font-sign text-3xl font-bold uppercase tracking-wide">Team settings: {team.data?.name}</h1>
      </div>
      <ErrorBanner error={error} />

      <section className="space-y-3 border border-line bg-surface p-4">
        <h2 className="font-sign text-xl font-semibold uppercase tracking-wider">Members</h2>
        <ul className="divide-y divide-line">
          {members.data?.map((mem) => {
            const display = mem.profile?.display_name ?? mem.user_id
            return (
              <li key={mem.user_id} className="flex items-center justify-between gap-3 px-4 py-2">
                <span className="min-w-0 truncate font-body">{display}</span>
                <span className="flex items-center gap-2">
                  {isOwner ? (
                    <>
                      <select
                        aria-label={`Role for ${display}`}
                        className={`${fieldClass} !w-auto !px-2 !py-1 !text-sm`}
                        value={mem.role}
                        onChange={(e) => m.setMemberRole.mutate({ userId: mem.user_id, role: e.target.value as Role })}
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className={buttonClass('ghost', 'sm')}
                        onClick={() => m.removeMember.mutate(mem.user_id)}
                      >
                        {`Remove ${display}`}
                      </button>
                    </>
                  ) : (
                    <span className="font-sign text-sm font-semibold uppercase tracking-wider text-muted">{mem.role}</span>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      </section>

      {showAction(role, 'invites.manage') && (
        <section className="space-y-3 border border-line bg-surface p-4">
          <h2 className="font-sign text-xl font-semibold uppercase tracking-wider">Invites</h2>
          <div className="flex items-center gap-2">
            <label className={labelClass}>
              Invite role{' '}
              <select
                className={`${fieldClass} !w-auto !px-2 !py-1 !text-sm`}
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as 'member' | 'viewer')}
              >
                <option value="member">member</option>
                <option value="viewer">viewer</option>
              </select>
            </label>
            <button
              type="button"
              className={buttonClass('primary')}
              onClick={() => m.createInvite.mutate(inviteRole)}
            >
              Create invite
            </button>
          </div>
          <ul className="space-y-2">
            {invites.data?.map((inv) => (
              <li key={inv.id} className="flex items-center gap-2">
                <span className="font-sign text-sm font-semibold uppercase tracking-wider text-muted">{inv.role}</span>
                <input
                  aria-label="Invite link"
                  readOnly
                  className={`${fieldClass} !py-1 !text-sm`}
                  value={inviteLink(inv.token)}
                />
                <button
                  type="button"
                  className={buttonClass('secondary', 'sm')}
                  onClick={() => void navigator.clipboard.writeText(inviteLink(inv.token))}
                >
                  Copy
                </button>
                <button
                  type="button"
                  className={buttonClass('secondary', 'sm')}
                  onClick={() => m.revokeInvite.mutate(inv.id)}
                >
                  Revoke
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3 border border-line border-l-4 border-l-rejected bg-surface p-4">
        <h2 className="font-sign text-xl font-semibold uppercase tracking-wider">Danger zone</h2>
        {showAction(role, 'team.rename') && (
          <form onSubmit={rename} className="flex items-end gap-2">
            <label className={labelClass}>
              Team name
              <input
                className={`${fieldClass} mt-1 block`}
                value={name ?? team.data?.name ?? ''}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </label>
            <button type="submit" className={buttonClass('secondary')}>
              Rename team
            </button>
          </form>
        )}
        <div className="flex gap-2">
          <button type="button" className={buttonClass('secondary')} onClick={leave}>
            Leave team
          </button>
          {showAction(role, 'team.delete') && (
            <button
              type="button"
              className={buttonClass('danger')}
              onClick={() => setConfirmDelete(true)}
            >
              Delete team
            </button>
          )}
        </div>
        {confirmDelete && (
          <ConfirmDialog
            label="Confirm delete team"
            confirmLabel="Delete team"
            message={`Delete ${team.data?.name}? This removes its boards, cards and members and cannot be undone.`}
            pending={m.deleteTeam.isPending}
            error={m.deleteTeam.error}
            onConfirm={deleteTeam}
            onCancel={() => setConfirmDelete(false)}
          />
        )}
      </section>
    </main>
  )
}
