import { Link } from 'react-router'
import { useAuth } from '../auth/useAuth'

export function NotFoundPage() {
  const { user } = useAuth()
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-signbar p-6 text-center text-signbar-ink">
      <h1 className="font-sign text-5xl font-bold uppercase tracking-wide">Not found</h1>
      <p className="font-body text-signbar-muted">There is nothing at this address.</p>
      <div className="flex gap-4 font-body font-semibold underline">
        <Link to="/" className="text-signbar-accent-ink">
          Go to the landing page
        </Link>
        {user && (
          <Link to="/teams" className="text-signbar-accent-ink">
            Open my teams
          </Link>
        )}
      </div>
    </main>
  )
}
