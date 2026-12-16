import type { HeadlineTone } from './headline'

export const TONE_CLASS: Record<HeadlineTone, string> = {
  allowed: 'text-allowed',
  filtered: 'text-accent-ink',
  rejected: 'text-rejected',
  guard: 'text-guard',
  error: 'text-ink',
}
