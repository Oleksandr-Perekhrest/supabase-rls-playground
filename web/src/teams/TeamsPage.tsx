import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ErrorBanner } from '../components/ErrorBanner'
import { buttonClass, fieldClass, labelClass, signLabelClass } from '../ui/styles'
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
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-sign text-3xl font-bold uppercase tracking-wide">Your teams</h1>
        <button
          type="button"
          className={buttonClass('primary')}
          onClick={() => {
            createTeam.reset()
            setOpen(true)
          }}
        >
          Create team
        </button>
      </div>
      <ErrorBanner error={teams.error} />
      {teams.data?.length === 0 && <p className="font-body text-sm text-muted">You are not in any team yet.</p>}
      <ul className="space-y-2">
        {teams.data?.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-3 border border-line border-l-4 border-l-accent bg-surface px-4 py-3">
            <Link className="min-w-0 truncate font-body text-lg font-semibold text-ink underline-offset-2 hover:underline" to={`/teams/${t.id}`}>
              {t.name}
            </Link>
            <span className="shrink-0 bg-column-head px-2 py-0.5 font-sign text-sm font-semibold uppercase tracking-wider text-column-head-ink">
              {t.role}
            </span>
          </li>
        ))}
      </ul>
      {open && (
        <form onSubmit={submit} aria-label="Create team" className="space-y-3 border border-line bg-surface p-4">
          <div className={signLabelClass}>New team</div>
          <label className={labelClass}>
            Team name
            <input
              className={`${fieldClass} mt-1 block`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoFocus
            />
          </label>
          <ErrorBanner error={createTeam.error} />
          <div className="flex gap-2">
            <button type="submit" disabled={createTeam.isPending} className={buttonClass('primary')}>
              Create
            </button>
            <button type="button" className={buttonClass('secondary')} onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </main>
  )
}
