import { useMyRoleState, useTeam } from '../teams/api'
import { CrossIcon } from '../ui/icons'
import { RAIL_HEADING } from '../ui/railHeading'
import { Switch } from '../ui/Switch'
import { useLastAttempt } from './attempts'
import { ACTION_LABELS, capabilityRows } from './capabilities'
import { cannotPhrases } from './cannot'
import { OUTCOME_TEXT } from './explain'
import { attemptHeadline, EMPTY_ATTEMPT } from './headline'
import { useForbiddenMode } from './prefs'
import { TONE_CLASS } from './tone'
import { useCurrentTeamId } from './useCurrentTeamId'
import { useProfile } from '../auth/useProfile'
import { useAuth } from '../auth/useAuth'

const CELL = { yes: 'Yes', own: 'Own only', no: 'No' } as const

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
  const { role, isPending: rolePending } = useMyRoleState(teamId)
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
      <div role="status" aria-label="Last attempt" className="space-y-1 border border-line bg-surface p-3">
        <h2 className={RAIL_HEADING}>Last attempt</h2>
        {!attempt || !headline ? (
          <div className="space-y-1">
            <p className="font-sign text-[34px] font-bold uppercase leading-tight tracking-[0.06em] text-muted">{EMPTY_ATTEMPT.word}</p>
            <p className="font-sign text-base font-semibold uppercase tracking-wide">{EMPTY_ATTEMPT.action}</p>
            <p className="text-muted">{EMPTY_ATTEMPT.help}</p>
          </div>
        ) : (
          <div className="space-y-1">
            <p key={attempt.at} className={`font-sign text-[34px] font-bold leading-tight ${TONE_CLASS[headline.tone]}`}>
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
      {teamId !== null && rolePending && (
        // Neutral placeholder: same footprint, no claim, until the membership is known.
        <div aria-hidden="true" className="space-y-2">
          <div className="h-4 w-2/3 bg-column" />
          <div className="h-4 w-1/2 bg-column" />
        </div>
      )}
      {teamId !== null && !rolePending && (
        <div className="space-y-2">
          {role !== null && (
            <h2 className={RAIL_HEADING}>
              As {name} ({role}) you cannot
            </h2>
          )}
          {phrases.length === 0 ? (
            <p>Nothing is locked for your role here.</p>
          ) : role === null ? (
            <p>{phrases[0]}</p>
          ) : (
            <ul className="space-y-1">
              {phrases.map((phrase) => (
                <li key={phrase} className="flex items-start gap-2">
                  <CrossIcon size={16} className="mt-0.5 shrink-0 text-rejected" />
                  <span>{phrase}</span>
                </li>
              ))}
            </ul>
          )}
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
