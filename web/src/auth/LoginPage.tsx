import { useState, type FormEvent } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { ErrorBanner } from '../components/ErrorBanner'
import { isDemoTab, leaveDemoTab } from '../demo/storage'
import { safeNext } from '../lib/safe-next'
import { supabase } from '../lib/supabase'
import { AuthLayout, inputClass, primaryButtonClass } from './AuthLayout'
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
        <label className="block text-sm">
          Email
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
        </label>
        <label className="block text-sm">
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
          className="w-full rounded border border-gray-300 px-3 py-2 disabled:opacity-50"
        >
          Continue with GitHub
        </button>
        {!githubEnabled && <p className="text-xs text-gray-500">GitHub login is not configured here</p>}
      </div>
      <p className="text-sm">
        No account? <Link to={`/signup?next=${encodeURIComponent(next)}`} className="text-blue-600 underline">Sign up</Link>
      </p>
    </AuthLayout>
  )
}
