import { useId } from 'react'

type Props = {
  label: string
  checked: boolean
  onChange: (on: boolean) => void
  description?: string
}

export function Switch({ label, checked, onChange, description }: Props) {
  const descId = useId()
  return (
    <div className="flex flex-col gap-1">
      <label className="inline-flex cursor-pointer items-center gap-2 font-body text-sm font-semibold text-ink">
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-describedby={description ? descId : undefined}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="relative inline-block h-5 w-9 shrink-0 border border-control bg-surface transition-colors peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus after:absolute after:left-0.5 after:top-0.5 after:h-3.5 after:w-3.5 after:bg-control after:transition-transform peer-checked:after:translate-x-4 peer-checked:after:bg-on-accent"
        />
        {label}
      </label>
      {description && (
        <p id={descId} className="font-body text-sm text-muted">
          {description}
        </p>
      )}
    </div>
  )
}
