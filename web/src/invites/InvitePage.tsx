import { useQueryClient } from '@tanstack/react-query'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { supabase } from '../lib/supabase'
import { buttonClass } from '../ui/styles'

const MESSAGES: Record<string, string> = {
  invite_not_found: 'This invite link is not valid.',
  invite_expired: 'This invite has expired. Ask the team owner for a new one.',
  invite_used: 'This invite was already used.',
  already_member: 'You are already a member of this team.',
  demo_guard: "Demo teams can't take new members.",
}
const GENERIC = 'Something went wrong. Try again.'

async function errorCode(error: unknown): Promise<string | null> {
  if (!(error instanceof FunctionsHttpError)) return null
  try {
    const body = (await (error.context as Response).json()) as { error?: unknown }
    return typeof body.error === 'string' ? body.error : null
  } catch {
    return null
  }
}

export function InvitePage() {
  const { token = '' } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  async function join() {
    setBusy(true)
    setFailed(false)
    setCode(null)
    const { data, error } = await supabase.functions.invoke<{ team_id: string }>('accept-invite', {
      body: { token },
    })
    if (error || !data?.team_id) {
      const c = error ? await errorCode(error) : null
      if (c && c in MESSAGES) setCode(c)
      else setFailed(true)
      setBusy(false)
      return
    }
    await qc.invalidateQueries({ queryKey: ['teams'] })
    void navigate(`/teams/${data.team_id}`)
  }

  const message = code ? MESSAGES[code] : failed ? GENERIC : null

  return (
    <main className="mx-auto max-w-md space-y-4 p-6">
      <h1 className="font-sign text-3xl font-bold uppercase tracking-wide">Team invite</h1>
      <p className="font-body text-sm text-muted">You have been invited to join a team.</p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void join()}
        className={buttonClass('primary')}
      >
        Join team
      </button>
      {message && (
        <div role="alert" className="space-y-1 rounded-none border border-l-4 border-rejected bg-surface px-3 py-2 font-body text-sm text-rejected">
          <p>{message}</p>
          {code === 'already_member' && (
            <Link to="/teams" className="text-accent-ink underline underline-offset-2">
              Open team
            </Link>
          )}
        </div>
      )}
    </main>
  )
}
