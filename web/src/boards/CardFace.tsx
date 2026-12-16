import type { ReactNode } from 'react'

type Props = {
  title: string
  assigneeName: string | null
  avatar?: ReactNode
  live?: { actor: string; verb: string }
}

export function CardFace({ title, assigneeName, avatar, live }: Props) {
  return (
    <span
      className={`flex w-full min-w-0 border-l-4 bg-surface text-ink-card ${live ? 'border-live outline outline-2 outline-live' : 'border-line'}`}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1 px-3 py-2">
        <span title={title} className="line-clamp-3 min-w-0 break-words font-body text-sm font-semibold">
          {title}
        </span>
        {avatar ??
          (assigneeName && (
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <span
                aria-hidden="true"
                data-initial={assigneeName.charAt(0)}
                className="inline-flex size-5 shrink-0 items-center justify-center bg-column-head font-sign text-xs font-semibold uppercase text-column-head-ink before:content-[attr(data-initial)]"
              />
              <span className="min-w-0 truncate">{assigneeName}</span>
            </span>
          ))}
        {live && (
          <span className="font-sign text-xs font-semibold uppercase tracking-wider text-live-ink">
            {`${live.actor} is ${live.verb}`}
          </span>
        )}
      </span>
    </span>
  )
}
