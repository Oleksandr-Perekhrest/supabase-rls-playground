export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost'
export type ButtonSize = 'sm' | 'md'

const base =
  'inline-flex items-center justify-center gap-1 font-body font-semibold rounded-none border disabled:cursor-not-allowed disabled:opacity-50'

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-on-accent border-accent hover:brightness-110',
  secondary: 'bg-transparent text-ink border-control hover:bg-column',
  danger: 'bg-rejected text-on-rejected border-rejected hover:brightness-110',
  ghost: 'bg-transparent text-ink border-transparent hover:bg-column',
}

const sizes: Record<ButtonSize, string> = {
  sm: 'px-2 py-1 text-sm',
  md: 'px-3 py-2 text-base',
}

export function buttonClass(variant: ButtonVariant, size: ButtonSize = 'md'): string {
  return `${base} ${variants[variant]} ${sizes[size]}`
}

export const fieldClass =
  'w-full rounded-none border border-control bg-surface px-3 py-2 font-body text-base text-ink placeholder:text-muted'

export const labelClass = 'block font-body text-sm font-semibold text-ink'

export const signLabelClass = 'font-sign text-sm font-semibold uppercase tracking-wider text-muted'
