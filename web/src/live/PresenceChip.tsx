import type { ReactNode } from 'react'

// Focusable, so keyboard and touch users get the name too: the tooltip shows on hover and focus.
export function PresenceChip({ name, className, children }: { name: string; className: string; children: ReactNode }) {
  return (
    <span
      role="img"
      aria-label={name}
      tabIndex={0}
      className={`group relative flex size-8 items-center justify-center border-2 bg-surface font-sign text-xs font-bold uppercase tracking-wider text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${className}`}
    >
      <span aria-hidden="true">{children}</span>
      <span
        aria-hidden="true"
        data-testid="presence-tooltip"
        className="pointer-events-none absolute left-1/2 top-full z-20 mt-1 hidden -translate-x-1/2 whitespace-nowrap bg-ink px-2 py-1 font-body text-xs font-normal normal-case tracking-normal text-ground group-hover:block group-focus-visible:block"
      >
        {name}
      </span>
    </span>
  )
}
