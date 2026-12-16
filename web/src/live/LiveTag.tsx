import type { Tag } from './signals'

export function LiveTag({ tag }: { tag: Tag }) {
  return (
    <p
      data-testid="live-tag"
      className={`px-1 font-sign text-xs font-semibold uppercase tracking-wider ${tag.denied ? 'text-rejected' : 'text-live-ink'}`}
    >
      {tag.text}
      {tag.extra > 0 && ` +${tag.extra}`}
    </p>
  )
}
