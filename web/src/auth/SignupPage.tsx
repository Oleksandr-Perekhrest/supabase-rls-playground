import { useState, type FormEvent } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { ErrorBanner } from '../components/ErrorBanner'
import { isDemoTab, leaveDemoTab } from '../demo/storage'
import { safeNext } from '../lib/safe-next'
import { supabase } from '../lib/supabase'
import { AuthLayout, inputClass, primaryButtonClass } from './AuthLayout'
import { useAuth } from './useAuth'

export function SignupPage() {
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const { user } = useAuth()
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [needsConfirmation, setNeedsConfirmation] = useState(false)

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
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName }, emailRedirectTo: window.location.origin + next },
    })
    if (error) setError(error)
    else if (!data.session) setNeedsConfirmation(true)
    setBusy(false)
  }

  return (
    <AuthLayout title="Sign up">
      {needsConfirmation ? (
        <p>Check your email to confirm your account.</p>
      ) : (
        <form onSubmit={onSubmit} className="space-y-3">
          <label className="block text-sm">
            Display name
            <input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} className={inputClass} />
          </label>
          <label className="block text-sm">
            Email
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
          </label>
          <label className="block text-sm">
            Password
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
            />
          </label>
          <ErrorBanner error={error} />
          <button type="submit" disabled={busy} className={primaryButtonClass}>
            Create account
          </button>
        </form>
      )}
      <p className="text-sm">
        Already have an account? <Link to={`/login?next=${encodeURIComponent(next)}`} className="text-blue-600 underline">Log in</Link>
      </p>
    </AuthLayout>
  )
}
