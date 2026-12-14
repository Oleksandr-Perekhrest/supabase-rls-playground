import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { ErrorBanner } from '../components/ErrorBanner'
import { startDemoSession } from '../demo/session'
import { DEMO_USERS, type DemoUserKey } from '../demo/users'
import { useDemoPublicBoardId } from '../public/api'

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

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">Team Kanban</h1>
        <p className="text-gray-700">A team Kanban board that demonstrates Supabase Row Level Security.</p>
      </header>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Try the demo, no sign-up</h2>
        <div className="flex flex-wrap gap-2">
          {DEMO_USERS.map((u) => (
            <button
              key={u.key}
              type="button"
              disabled={pending}
              onClick={() => void login(u.key)}
              className="rounded bg-blue-600 px-3 py-2 text-sm text-white disabled:opacity-50"
            >
              Log in as {u.name} ({u.label})
            </button>
          ))}
        </div>
        <ErrorBanner error={error} />
      </section>
      <nav className="flex flex-wrap gap-4 text-sm text-blue-700 underline">
        {user && <Link to="/teams">Open my teams</Link>}
        <Link to="/signup">Sign up</Link>
        <Link to="/login">Log in</Link>
        {publicBoard.data && <Link to={`/public/boards/${publicBoard.data}`}>View a public demo board</Link>}
        <a href="https://github.com/Oleksandr-Perekhrest/supabase-rls-playground">View the code on GitHub</a>
      </nav>
    </main>
  )
}
