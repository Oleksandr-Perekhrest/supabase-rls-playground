import { useLastAttempt } from '../demo/attempts'
import { ACTION_LABELS } from '../demo/capabilities'
import { attemptHeadline } from '../demo/headline'
import { TONE_CLASS } from '../demo/tone'

// One-row departures line under the sign bar on narrow screens. A plain button (no role="status"): the drawer holds the live one.
export function RlsStrip({ onOpen }: { onOpen: () => void }) {
  const attempt = useLastAttempt()
  if (!attempt) return null
  const headline = attemptHeadline(attempt)
  const policy = attempt.policies[0]?.name
  return (
    <button
      type="button"
      aria-label="Open RLS panel"
      onClick={onOpen}
      className="flex w-full shrink-0 items-center gap-3 border-b border-line bg-column px-4 py-2 text-left font-sign text-base font-semibold uppercase tracking-wide"
    >
      <span className={`shrink-0 ${TONE_CLASS[headline.tone]}`}>{headline.word}</span>
      <span className="min-w-0 shrink truncate">{ACTION_LABELS[attempt.action]}</span>
      {policy && <span className="min-w-0 flex-1 truncate font-mono text-sm font-normal normal-case text-live-ink">{policy}</span>}
    </button>
  )
}
