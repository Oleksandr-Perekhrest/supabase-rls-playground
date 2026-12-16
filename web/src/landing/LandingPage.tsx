import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { ErrorBanner } from '../components/ErrorBanner'
import { startDemoSession } from '../demo/session'
import { DEMO_USERS, type DemoUserKey } from '../demo/users'
import { useDemoPublicBoardId } from '../public/api'
import { GATES } from './gates'

export function LandingPage() {
  const { user } = useAuth()
  const publicBoard = useDemoPublicBoardId()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<unknown>(null)

  async function login(key: DemoUserKey) {
    setPending(true)
    setError(null)
    try {
      await startDemoSession(key)
    } catch (e) {
      setError(e)
      setPending(false)
    }
  }

  const REPO = 'https://github.com/Oleksandr-Perekhrest/supabase-rls-playground'
  const linkClass = 'text-accent-ink underline underline-offset-2 hover:brightness-110'
  const seen = [
    { text: 'RLS rejects or filters real requests.', href: `${REPO}#how-authorization-works` },
    { text: 'Ghosts work the board every few minutes.', href: `${REPO}#try-it` },
    { text: 'The shared world resets daily at 03:01 UTC.', href: `${REPO}#try-it` },
  ]

  return (
    <div className="min-h-screen bg-ground text-ink">
      <header className="flex h-16 items-center bg-signbar px-4 text-signbar-ink">
        <span className="flex items-center gap-2 font-sign text-xl font-bold uppercase tracking-wide">
          <span aria-hidden="true" className="flex size-8 items-center justify-center bg-signbar-accent text-signbar-on-accent">
            K
          </span>
          Team Kanban
        </span>
      </header>
      <main className="mx-auto max-w-6xl space-y-10 px-4 py-10">
        <section className="space-y-3">
          <h1 className="font-sign text-5xl font-bold uppercase tracking-wide">Team Kanban</h1>
          <p className="max-w-2xl text-lg text-muted">A team Kanban board that demonstrates Supabase Row Level Security.</p>
        </section>
        <section aria-label="Demo logins" className="space-y-3">
          <h2 className="font-sign text-3xl font-bold uppercase tracking-wide">Choose your gate. No sign-up.</h2>
          <ul className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-4">
            {DEMO_USERS.map((u) => {
              const g = GATES[u.key]
              return (
                <li key={u.key} className="relative flex flex-col items-start gap-3 border border-line bg-surface p-4 text-ink hover:border-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus)]">
                  <span aria-hidden="true" className="flex size-10 items-center justify-center bg-accent font-sign text-2xl font-bold text-on-accent">
                    {g.gate}
                  </span>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => void login(u.key)}
                    aria-describedby={`gate-${u.key}`}
                    className="w-full min-w-0 rounded-none border-0 bg-transparent p-0 text-left font-sign text-xl font-bold uppercase tracking-wide text-ink after:absolute after:inset-0 after:content-[''] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Log in as {u.name} ({u.label})
                  </button>
                  <span id={`gate-${u.key}`} className="text-sm text-muted">
                    Gate {g.gate}. {g.summary}
                  </span>
                </li>
              )
            })}
          </ul>
          <ErrorBanner error={error} />
        </section>
        <nav aria-label="More ways in" className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {user && <Link className={linkClass} to="/teams">Open my teams</Link>}
          {publicBoard.data && (
            <Link className={linkClass} to={`/public/boards/${publicBoard.data}`}>View a public demo board</Link>
          )}
          <Link className={linkClass} to="/signup">Sign up</Link>
          <Link className={linkClass} to="/login">Log in</Link>
          <a className={linkClass} href={REPO}>View the code on GitHub</a>
        </nav>
        <section aria-label="What you'll see" className="space-y-3 border-t border-line pt-6">
          <h2 className="font-sign text-3xl font-bold uppercase tracking-wide">What you&apos;ll see</h2>
          <ul className="grid gap-4 md:grid-cols-3">
            {seen.map((s) => (
              <li key={s.text} className="text-sm">
                <a className={linkClass} href={s.href}>{s.text}</a>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  )
}
