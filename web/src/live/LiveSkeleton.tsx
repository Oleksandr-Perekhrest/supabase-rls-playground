export function LiveSkeleton({
  label,
  verb,
  column = false,
}: {
  label: string
  verb: 'adding a card' | 'adding a column'
  column?: boolean
}) {
  return (
    <div
      data-testid="live-skeleton"
      className={`border border-dashed border-live px-3 py-2 font-sign text-xs font-semibold uppercase tracking-wider text-live-ink motion-safe:animate-pulse ${
        column ? 'h-40 w-[300px] shrink-0 bg-column' : ''
      }`}
    >
      {`${label} is ${verb}`}
    </div>
  )
}
