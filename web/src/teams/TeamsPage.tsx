import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ErrorBanner } from '../components/ErrorBanner'
import { useTeamMutations, useTeams } from './api'

export function TeamsPage() {
  const teams = useTeams()
  const { createTeam } = useTeamMutations()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')

  function submit(e: FormEvent) {
    e.preventDefault()
    createTeam.mutate(name.trim(), {
      onSuccess: () => {
        setOpen(false)
        setName('')
      },
    })
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Your teams</h1>
        <button
          type="button"
          className="rounded bg-gray-900 px-3 py-1.5 text-sm text-white"
          onClick={() => {
            createTeam.reset()
            setOpen(true)
          }}
        >
          Create team
        </button>
      </div>
      <ErrorBanner error={teams.error} />
      {teams.data?.length === 0 && <p className="text-sm text-gray-600">You are not in any team yet.</p>}
      <ul className="divide-y divide-gray-200 rounded border border-gray-200">
        {teams.data?.map((t) => (
          <li key={t.id} className="flex items-center justify-between px-4 py-3">
            <Link className="font-medium text-blue-700 hover:underline" to={`/teams/${t.id}`}>
              {t.name}
            </Link>
            <span className="text-xs text-gray-500">{t.role}</span>
          </li>
        ))}
      </ul>
      {open && (
        <div role="dialog" aria-label="Create team" className="space-y-3 rounded border border-gray-300 bg-white p-4 shadow">
          <form onSubmit={submit} className="space-y-3">
            <label className="block text-sm">
              Team name
              <input
                className="mt-1 block w-full rounded border border-gray-300 px-2 py-1"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                autoFocus
              />
            </label>
            <ErrorBanner error={createTeam.error} />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={createTeam.isPending}
                className="rounded bg-gray-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
              >
                Create
              </button>
              <button type="button" className="rounded border px-3 py-1.5 text-sm" onClick={() => setOpen(false)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  )
}
