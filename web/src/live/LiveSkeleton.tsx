export function LiveSkeleton({
  label,
  verb,
  column = false,
  item = false,
}: {
  label: string
  verb: 'adding a card' | 'adding a column'
  column?: boolean
  /** Render as a list item, for a skeleton inside a `<ul>`. */
  item?: boolean
}) {
  const Tag = item ? 'li' : 'div'
  return (
    <Tag
      data-testid="live-skeleton"
      className={`border border-dashed border-live px-3 py-2 font-sign text-xs font-semibold uppercase tracking-wider text-live-ink motion-safe:animate-pulse ${
        column ? 'h-40 w-[300px] shrink-0 bg-column' : ''
      }`}
    >
      {`${label} is ${verb}`}
    </Tag>
  )
}
