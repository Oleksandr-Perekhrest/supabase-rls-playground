import { ExpandIcon, RestoreIcon, CrossIcon } from '../ui/icons'

type Props = { title: string; expanded: boolean; onToggleExpand: () => void; onClose: () => void }

const iconButton =
  'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-none border border-control bg-surface text-ink hover:bg-column'

export function DialogHeader({ title, expanded, onToggleExpand, onClose }: Props) {
  const toggleLabel = expanded ? 'Restore card size' : 'Expand card'
  return (
    <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-surface px-5 py-3">
      <h2 className="min-w-0 flex-1 truncate font-sign text-sm font-semibold uppercase tracking-wider text-ink">{title}</h2>
      <button type="button" aria-label={toggleLabel} title={toggleLabel} className={iconButton} onClick={onToggleExpand}>
        {expanded ? <RestoreIcon /> : <ExpandIcon />}
      </button>
      <button type="button" aria-label="Close" title="Close" className={iconButton} onClick={onClose}>
        <CrossIcon />
      </button>
    </header>
  )
}
