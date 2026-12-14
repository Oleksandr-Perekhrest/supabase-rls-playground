import { useQueryClient } from '@tanstack/react-query'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { supabase } from '../lib/supabase'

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
      <h1 className="text-2xl font-semibold">Team invite</h1>
      <p className="text-sm text-gray-600">You have been invited to join a team.</p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void join()}
        className="rounded bg-gray-900 px-3 py-2 text-white disabled:opacity-50"
      >
        Join team
      </button>
      {message && (
        <div role="alert" className="space-y-1 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          <p>{message}</p>
          {code === 'already_member' && (
            <Link to="/teams" className="text-blue-700 underline">
              Open team
            </Link>
          )}
        </div>
      )}
    </main>
  )
}
