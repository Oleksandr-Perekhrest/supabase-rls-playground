import { useState, type FormEvent } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { ErrorBanner } from '../components/ErrorBanner'
import { isDemoTab, leaveDemoTab } from '../demo/storage'
import { safeNext } from '../lib/safe-next'
import { supabase } from '../lib/supabase'
import { labelClass } from '../ui/styles'
import { AuthLayout, inputClass, primaryButtonClass } from './AuthLayout'
import { GithubButton } from './GithubButton'
import { useAuth } from './useAuth'

export function LoginPage() {
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const { user } = useAuth()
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
      <GithubButton next={next} />
      <p className="font-body text-sm">
        No account? <Link to={`/signup?next=${encodeURIComponent(next)}`} className="text-accent-ink underline underline-offset-2 hover:brightness-110">Sign up</Link>
      </p>
    </AuthLayout>
  )
}
