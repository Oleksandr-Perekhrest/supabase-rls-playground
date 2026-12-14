import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createBoard, useBoards } from '../boards/api'
import { useShowAction } from '../demo/prefs'
import { ErrorBanner } from '../components/ErrorBanner'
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
      {team.data === null && <p>Team not found, or you are not a member.</p>}
      {team.data && (
        <>
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-semibold">{team.data.name}</h1>
            <Link className="text-sm text-blue-700 hover:underline" to={`/teams/${teamId}/settings`}>
              Settings
            </Link>
          </div>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Boards</h2>
            {showAction(role, 'board.create') && (
              <button
                type="button"
                className="rounded bg-gray-900 px-3 py-1.5 text-sm text-white"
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
          {boards.data?.length === 0 && <p className="text-sm text-gray-600">No boards yet.</p>}
          <ul className="divide-y divide-gray-200 rounded border border-gray-200">
            {boards.data?.map((b) => (
              <li key={b.id} className="px-4 py-3">
                <Link className="font-medium text-blue-700 hover:underline" to={`/boards/${b.id}`}>
                  {b.name}
                </Link>
              </li>
            ))}
          </ul>
          {open && (
            <form onSubmit={submit} className="space-y-3 rounded border border-gray-300 bg-white p-4 shadow">
              <label className="block text-sm">
                Board name
                <input
                  className="mt-1 block w-full rounded border border-gray-300 px-2 py-1"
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
                  className="rounded bg-gray-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
                >
                  Create
                </button>
                <button type="button" className="rounded border px-3 py-1.5 text-sm" onClick={() => setOpen(false)}>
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
