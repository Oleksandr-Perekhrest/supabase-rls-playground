import { useState, type FormEvent } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { ErrorBanner } from '../components/ErrorBanner'
import { isDemoTab, leaveDemoTab } from '../demo/storage'
import { safeNext } from '../lib/safe-next'
import { supabase } from '../lib/supabase'
import { labelClass } from '../ui/styles'
import { AuthLayout, inputClass, primaryButtonClass, secondaryButtonClass } from './AuthLayout'
import { useAuth } from './useAuth'
import { useGithubEnabled } from './useGithubEnabled'

export function LoginPage() {
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const { user } = useAuth()
  const githubEnabled = useGithubEnabled()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  if (isDemoTab()) {
    // A regular session must live in localStorage, not in this tab's demo storage: leave and reload.
    leaveDemoTab()
    window.location.assign(window.location.pathname + window.location.search)
    return null
  }

  if (user) return <Navigate to={next} replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setError(error)
    setBusy(false)
  }

  async function onGithub() {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'github',
      options: { redirectTo: window.location.origin + next },
    })
    if (error) setError(error)
  }

  return (
    <AuthLayout title="Log in">
      <form onSubmit={onSubmit} className="space-y-3">
        <label className={labelClass}>
          Email
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
        </label>
        <label className={labelClass}>
          Password
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </label>
        <ErrorBanner error={error} />
        <button type="submit" disabled={busy} className={primaryButtonClass}>
          Log in
        </button>
      </form>
      <div className="space-y-1">
        <button
          type="button"
          disabled={!githubEnabled}
          onClick={onGithub}
          className={secondaryButtonClass}
        >
          Continue with GitHub
        </button>
        {!githubEnabled && <p className="font-body text-sm text-muted">GitHub login is not configured here</p>}
      </div>
      <p className="font-body text-sm">
        No account? <Link to={`/signup?next=${encodeURIComponent(next)}`} className="text-accent-ink underline underline-offset-2 hover:brightness-110">Sign up</Link>
      </p>
    </AuthLayout>
  )
}
