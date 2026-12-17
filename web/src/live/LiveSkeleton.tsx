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
  // Only a tint layer behind the text pulses: fading the text itself drops it below AA contrast mid-pulse.
  // Keep the tint at 5%: live-ink on the light column colour is 4.66:1 under it, 4.4:1 under 10%.
  return (
    <Tag
      data-testid="live-skeleton"
      className={`relative border border-dashed border-live px-3 py-2 font-sign text-xs font-semibold uppercase tracking-wider text-live-ink ${
        column ? 'h-40 w-[300px] shrink-0 snap-start bg-column' : ''
      }`}
    >
      <span aria-hidden="true" className="absolute inset-0 bg-live/5 motion-safe:animate-pulse" />
      <span className="relative">{`${label} is ${verb}`}</span>
    </Tag>
  )
}
