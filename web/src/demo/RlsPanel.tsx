import { useAuth } from '../auth/useAuth'
import { useProfile } from '../auth/useProfile'
import { useMyRole } from '../teams/api'
import { useLastAttempt } from './attempts'
import { ACTION_LABELS, capabilityRows } from './capabilities'
import { OUTCOME_TEXT } from './explain'
import { useForbiddenMode } from './prefs'
import { useCurrentTeamId } from './useCurrentTeamId'

const CELL = { yes: 'Yes', own: 'Own only', no: 'No' } as const

export function RlsPanel() {
  const { user } = useAuth()
  const profile = useProfile()
  const teamId = useCurrentTeamId()
  const role = useMyRole(teamId)
  const [forbidden, setForbidden] = useForbiddenMode()
  const attempt = useLastAttempt()
  const name = profile.data?.display_name ?? user?.email ?? ''

  return (
    <aside aria-label="RLS demo panel" className="w-80 shrink-0 space-y-4 border-l border-gray-200 bg-gray-50 p-4 text-sm">
      <p>Signed in as {name}</p>
      <p>
        {teamId === null
          ? 'Open a team or board to see your role.'
          : role === null
            ? 'Role in this team: not a member'
            : `Role in this team: ${role}`}
      </p>
      {teamId !== null && (
        <table className="w-full text-left">
          <caption className="mb-1 text-left font-semibold">What you can do here</caption>
          <tbody>
            {capabilityRows(role).map((r) => (
              <tr key={r.action} className="border-t border-gray-200">
                <td className="py-0.5">{r.label}</td>
                <td className="py-0.5">{CELL[r.allowed]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div>
        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" checked={forbidden} onChange={(e) => setForbidden(e.target.checked)} />
          Try forbidden actions
        </label>
        <p className="text-gray-600">Shows every button. Clicks send real requests; RLS decides.</p>
      </div>
      <div role="status" aria-label="Last attempt">
        <h2 className="font-semibold">Last attempt</h2>
        {attempt && (
          <div className="space-y-1">
            <p>{ACTION_LABELS[attempt.action]}</p>
            <p className="font-medium">
              {attempt.outcome === 'guard' ? (attempt.guard?.title ?? 'Guard (not RLS)') : OUTCOME_TEXT[attempt.outcome]}
            </p>
            {attempt.message && <p>{attempt.message}</p>}
            {attempt.outcome === 'guard' && (
              <>
                {attempt.guard && <p>{attempt.guard.description}</p>}
                <p>
                  {attempt.guard?.name === 'demo_guard'
                    ? 'On a regular team, RLS would decide with:'
                    : 'RLS policy for this action (it allows you; the trigger blocked you):'}
                </p>
              </>
            )}
            {attempt.policies.map((p) => (
              <div key={`${p.schema}.${p.table}.${p.name}`} className="space-y-0.5">
                <p className="font-mono">{p.name}</p>
                {p.comment && <p>{p.comment}</p>}
                {p.using && <code className="block whitespace-pre-wrap break-words text-xs">using: {p.using}</code>}
                {p.check && <code className="block whitespace-pre-wrap break-words text-xs">with check: {p.check}</code>}
              </div>
            ))}
            <p className="text-xs text-gray-600">
              Postgres doesn't name the blocking policy; this is the likely one, from the generated policy map.
            </p>
          </div>
        )}
      </div>
    </aside>
  )
}
