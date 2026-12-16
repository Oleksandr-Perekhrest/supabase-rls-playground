const STATUS_CLASS = {
  DONE: 'text-allowed',
  DENIED: 'text-rejected',
  LIVE: 'text-live-ink',
} as const

export function DepartureRow({
  time,
  dateTime,
  text,
  status,
}: {
  time: string
  dateTime?: string
  text: string
  status: 'DONE' | 'DENIED' | 'LIVE'
}) {
  return (
    <li className="grid grid-cols-[3.25rem_1fr_auto] items-baseline gap-2 border-t border-line py-1.5 first:border-t-0">
      <time dateTime={dateTime} className="font-sign text-sm font-semibold tabular-nums text-muted">
        {time}
      </time>
      <span className="min-w-0 break-words">{text}</span>
      <span className={`font-sign text-xs font-bold uppercase tracking-wider ${STATUS_CLASS[status]}`}>{status}</span>
    </li>
  )
}
