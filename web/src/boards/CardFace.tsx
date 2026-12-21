import type { ReactNode } from 'react'
import { CommentIcon } from '../ui/icons'

const LIVE_CLASS = {
  none: 'border-line',
  live: 'border-live outline outline-2 outline-live',
  denied: 'border-rejected outline outline-2 outline-rejected',
}

type Props = {
  title: string
  assigneeName: string | null
  avatar?: ReactNode
  live?: 'live' | 'denied'
  commentCount?: number
}

export function CardFace({ title, assigneeName, avatar, live, commentCount }: Props) {
  return (
    <span
      className={`flex w-full min-w-0 border-l-4 bg-surface text-ink-card ${LIVE_CLASS[live ?? 'none']}`}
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
        {commentCount !== undefined && commentCount > 0 && (
          <span className="flex items-center gap-1 text-xs text-muted">
            <CommentIcon size={14} />
            <span aria-hidden="true">{commentCount}</span>
            <span className="sr-only">
              {commentCount} {commentCount === 1 ? 'comment' : 'comments'}
            </span>
          </span>
        )}
      </span>
    </span>
  )
}
