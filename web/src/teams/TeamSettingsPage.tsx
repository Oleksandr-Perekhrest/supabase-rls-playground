import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { ErrorBanner } from '../components/ErrorBanner'
import { useShowAction } from '../demo/prefs'
import type { Role } from '../lib/types'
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
    m.setMemberRole.error ?? m.removeMember.error ?? m.leaveTeam.error ?? m.createInvite.error ?? m.revokeInvite.error

  function rename(e: FormEvent) {
    e.preventDefault()
    m.renameTeam.mutate((name ?? team.data?.name ?? '').trim(), { onSuccess: () => setName(null) })
  }

  function leave() {
    if (!user) return
    m.leaveTeam.mutate(user.id, { onSuccess: () => void navigate('/teams') })
  }

  function deleteTeam() {
    m.deleteTeam.mutate(undefined, { onSuccess: () => void navigate('/teams') })
  }

  if (team.data === null) {
    return <main className="mx-auto max-w-3xl p-6">Team not found, or you are not a member.</main>
  }

  return (
    <main className="mx-auto max-w-3xl space-y-8 p-6">
      <div>
        <Link className="text-sm text-blue-700 hover:underline" to={`/teams/${teamId}`}>
          Back to team
        </Link>
        <h1 className="text-2xl font-semibold">Team settings: {team.data?.name}</h1>
      </div>
      <ErrorBanner error={error} />

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Members</h2>
        <ul className="divide-y divide-gray-200 rounded border border-gray-200">
          {members.data?.map((mem) => {
            const display = mem.profile?.display_name ?? mem.user_id
            return (
              <li key={mem.user_id} className="flex items-center justify-between gap-3 px-4 py-2">
                <span>{display}</span>
                <span className="flex items-center gap-2">
                  {isOwner ? (
                    <>
                      <select
                        aria-label={`Role for ${display}`}
                        className="rounded border border-gray-300 px-1 py-0.5 text-sm"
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
                        className="text-sm text-red-700 hover:underline"
                        onClick={() => m.removeMember.mutate(mem.user_id)}
                      >
                        {`Remove ${display}`}
                      </button>
                    </>
                  ) : (
                    <span className="text-sm text-gray-600">{mem.role}</span>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      </section>

      {showAction(role, 'invites.manage') && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Invites</h2>
          <div className="flex items-center gap-2">
            <label className="text-sm">
              Invite role{' '}
              <select
                className="rounded border border-gray-300 px-1 py-0.5"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as 'member' | 'viewer')}
              >
                <option value="member">member</option>
                <option value="viewer">viewer</option>
              </select>
            </label>
            <button
              type="button"
              className="rounded bg-gray-900 px-3 py-1.5 text-sm text-white"
              onClick={() => m.createInvite.mutate(inviteRole)}
            >
              Create invite
            </button>
          </div>
          <ul className="space-y-2">
            {invites.data?.map((inv) => (
              <li key={inv.id} className="flex items-center gap-2">
                <span className="text-xs text-gray-500">{inv.role}</span>
                <input
                  aria-label="Invite link"
                  readOnly
                  className="w-full rounded border border-gray-300 px-2 py-1 text-sm"
                  value={inviteLink(inv.token)}
                />
                <button
                  type="button"
                  className="rounded border px-2 py-1 text-sm"
                  onClick={() => void navigator.clipboard.writeText(inviteLink(inv.token))}
                >
                  Copy
                </button>
                <button
                  type="button"
                  className="rounded border px-2 py-1 text-sm text-red-700"
                  onClick={() => m.revokeInvite.mutate(inv.id)}
                >
                  Revoke
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Danger zone</h2>
        {showAction(role, 'team.rename') && (
          <form onSubmit={rename} className="flex items-end gap-2">
            <label className="text-sm">
              Team name
              <input
                className="mt-1 block rounded border border-gray-300 px-2 py-1"
                value={name ?? team.data?.name ?? ''}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </label>
            <button type="submit" className="rounded border px-3 py-1.5 text-sm">
              Rename team
            </button>
          </form>
        )}
        <div className="flex gap-2">
          <button type="button" className="rounded border px-3 py-1.5 text-sm" onClick={leave}>
            Leave team
          </button>
          {showAction(role, 'team.delete') && (
            <button
              type="button"
              className="rounded border border-red-300 px-3 py-1.5 text-sm text-red-700"
              onClick={() => setConfirmDelete(true)}
            >
              Delete team
            </button>
          )}
        </div>
        {confirmDelete && (
          <div role="dialog" aria-label="Confirm delete team" className="space-y-2 rounded border border-red-300 bg-white p-4 shadow">
            <p className="text-sm">
              Delete {team.data?.name}? This removes its boards, cards and members and cannot be undone.
            </p>
            <div className="flex gap-2">
              <button type="button" className="rounded bg-red-700 px-3 py-1.5 text-sm text-white" onClick={deleteTeam}>
                Delete team
              </button>
              <button type="button" className="rounded border px-3 py-1.5 text-sm" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>
    </main>
  )
}
