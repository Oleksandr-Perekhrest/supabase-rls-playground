import { useMyRole, useTeam } from '../teams/api'
import { Switch } from '../ui/Switch'
import { useLastAttempt } from './attempts'
import { ACTION_LABELS, capabilityRows } from './capabilities'
import { cannotPhrases } from './cannot'
import { OUTCOME_TEXT } from './explain'
import { attemptHeadline, type HeadlineTone } from './headline'
import { useForbiddenMode } from './prefs'
import { useCurrentTeamId } from './useCurrentTeamId'
import { useProfile } from '../auth/useProfile'
import { useAuth } from '../auth/useAuth'

const CELL = { yes: 'Yes', own: 'Own only', no: 'No' } as const

const TONE_CLASS: Record<HeadlineTone, string> = {
  allowed: 'text-allowed',
  filtered: 'text-accent-ink',
  rejected: 'text-rejected',
  guard: 'text-guard',
  error: 'text-ink',
}

// One span per word and separator so each group flips in with a small stagger (see .flip-in in index.css).
function FlipText({ text }: { text: string }) {
  return (
    <>
      {text.split(/( )/).map((part, i) =>
        part === ' ' ? (
          ' '
        ) : (
          <span key={i} className="flip-in inline-block" style={{ animationDelay: `${i * 40}ms` }}>
            {part}
          </span>
        ),
      )}
    </>
  )
}

export function RlsPanel() {
  const { user } = useAuth()
  const profile = useProfile()
  const teamId = useCurrentTeamId()
  const role = useMyRole(teamId)
  const team = useTeam(teamId)
  const [forbidden, setForbidden] = useForbiddenMode()
  const attempt = useLastAttempt()
  const name = profile.data?.display_name ?? user?.email ?? ''
  const headline = attempt ? attemptHeadline(attempt) : null
  const phrases = cannotPhrases(role, { demoTeam: team.data?.is_demo === true })

  return (
    <aside aria-label="RLS demo panel" className="min-w-0 space-y-4 font-body text-sm text-ink">
      <Switch
        label="Try forbidden actions"
        checked={forbidden}
        onChange={setForbidden}
        description="Shows every button. Clicks send real requests; RLS decides."
      />
      <div role="status" aria-label="Last attempt" className="space-y-1 border border-line bg-column p-3">
        <h2 className="font-sign text-xs font-semibold uppercase tracking-wider text-muted">Last attempt</h2>
        {!attempt || !headline ? (
          <p className="text-muted">
            Turn on Try forbidden actions, then try something your role can't do, like deleting someone else's card.
          </p>
        ) : (
          <div className="space-y-1">
            <p key={attempt.at} className={`font-sign text-2xl font-bold leading-tight ${TONE_CLASS[headline.tone]}`}>
              <FlipText text={headline.word} />
            </p>
            <p className="font-sign text-base font-semibold uppercase tracking-wide">{ACTION_LABELS[attempt.action]}</p>
            <p className="font-medium">
              {attempt.outcome === 'guard' ? (attempt.guard?.title ?? 'Guard (not RLS)') : OUTCOME_TEXT[attempt.outcome]}
            </p>
            {attempt.message && <p className="break-words text-muted">{attempt.message}</p>}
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
                <p className="break-words font-mono text-live-ink">{p.name}</p>
                {p.comment && <p>{p.comment}</p>}
                {(p.using || p.check) && (
                  <details>
                    <summary className="cursor-pointer text-muted">Show SQL</summary>
                    {p.using && <code className="block whitespace-pre-wrap break-words font-mono text-xs">using: {p.using}</code>}
                    {p.check && (
                      <code className="block whitespace-pre-wrap break-words font-mono text-xs">with check: {p.check}</code>
                    )}
                  </details>
                )}
              </div>
            ))}
            <p className="text-xs text-muted">
              Postgres doesn't name the blocking policy; this is the likely one, from the generated policy map.
            </p>
          </div>
        )}
      </div>
      {teamId !== null && (
        <div className="space-y-2">
          <p>
            {role !== null && (
              <>
                <span className="font-sign text-base font-semibold uppercase tracking-wide">
                  As {name} ({role}) you cannot
                </span>{' '}
              </>
            )}
            {phrases.length > 0 ? phrases.join(' · ') : 'Nothing is locked for your role here.'}
          </p>
          <details>
            <summary className="cursor-pointer text-muted">Show all permissions</summary>
            <table className="mt-2 w-full text-left">
              <caption className="mb-1 text-left font-semibold">What you can do here</caption>
              <tbody>
                {capabilityRows(role).map((r) => (
                  <tr key={r.action} className="border-t border-line">
                    <td className="py-0.5">{r.label}</td>
                    <td className="py-0.5">{CELL[r.allowed]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </div>
      )}
    </aside>
  )
}
