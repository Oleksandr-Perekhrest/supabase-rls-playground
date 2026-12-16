import { useState } from 'react'
import { ErrorBanner } from '../components/ErrorBanner'
import { supabase } from '../lib/supabase'
import { secondaryButtonClass } from './AuthLayout'
import { useGithubEnabled } from './useGithubEnabled'

export function GithubButton({ next }: { next: string }) {
  const githubEnabled = useGithubEnabled()
  const [error, setError] = useState<unknown>(null)

  async function onGithub() {
    setError(null)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'github',
      options: { redirectTo: window.location.origin + next },
    })
    if (error) setError(error)
  }

  return (
    <div className="space-y-1">
      <ErrorBanner error={error} />
      <button type="button" disabled={!githubEnabled} onClick={onGithub} className={secondaryButtonClass}>
        Continue with GitHub
      </button>
      {!githubEnabled && <p className="font-body text-sm text-muted">GitHub login is not configured here</p>}
    </div>
  )
}
