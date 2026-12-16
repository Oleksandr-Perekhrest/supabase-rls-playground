import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createBoard, useBoards } from '../boards/api'
import { useShowAction } from '../demo/prefs'
import { ErrorBanner } from '../components/ErrorBanner'
import { buttonClass, fieldClass, labelClass } from '../ui/styles'
import { useMyRole, useTeam } from './api'

export function TeamPage() {
  const { teamId = '' } = useParams()
  const team = useTeam(teamId)
  const role = useMyRole(teamId)
  const showAction = useShowAction()
  const boards = useBoards(teamId)
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const create = useMutation({
    mutationFn: (n: string) => createBoard(teamId, n),
    meta: { action: 'board.create' },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['boards', teamId] })
      setOpen(false)
      setName('')
    },
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    create.mutate(name.trim())
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <ErrorBanner error={team.error} />
      {team.data === null && <p className="font-body">Team not found, or you are not a member.</p>}
      {team.data && (
        <>
          <div className="flex items-center justify-between gap-3">
            <h1 className="min-w-0 truncate font-sign text-3xl font-bold uppercase tracking-wide">{team.data.name}</h1>
            <Link className="shrink-0 font-body text-sm font-semibold text-accent-ink underline underline-offset-2" to={`/teams/${teamId}/settings`}>
              Settings
            </Link>
          </div>
          <div className="flex items-center justify-between">
            <h2 className="font-sign text-xl font-semibold uppercase tracking-wider">Boards</h2>
            {showAction(role, 'board.create') && (
              <button
                type="button"
                className={buttonClass('primary')}
                onClick={() => {
                  create.reset()
                  setOpen(true)
                }}
              >
                New board
              </button>
            )}
          </div>
          <ErrorBanner error={boards.error} />
          {boards.data?.length === 0 && <p className="font-body text-sm text-muted">No boards yet.</p>}
          <ul className="space-y-2">
            {boards.data?.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 border border-line border-l-4 border-l-accent bg-surface px-4 py-3">
                <Link className="min-w-0 truncate font-body text-lg font-semibold text-ink underline-offset-2 hover:underline" to={`/boards/${b.id}`}>
                  {b.name}
                </Link>
                <span className="shrink-0 font-sign text-sm font-semibold uppercase tracking-wider text-muted">
                  {b.is_public ? 'Public' : 'Private'}
                </span>
              </li>
            ))}
          </ul>
          {open && (
            <form onSubmit={submit} className="space-y-3 border border-line bg-surface p-4">
              <label className={labelClass}>
                Board name
                <input
                  className={`${fieldClass} mt-1 block`}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  autoFocus
                />
              </label>
              <ErrorBanner error={create.error} />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={create.isPending}
                  className={buttonClass('primary')}
                >
                  Create
                </button>
                <button type="button" className={buttonClass('secondary')} onClick={() => setOpen(false)}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </main>
  )
}
