// Sanitizes the `?next=` redirect target so login can never bounce to another origin.
// Unit-tested: must not import supabase.ts.
const FALLBACK = '/teams'

function hasControlOrSpace(value: string): boolean {
  for (const ch of value) {
    const code = ch.charCodeAt(0)
    if (code <= 0x1f || code === 0x7f || /\s/.test(ch)) return true
  }
  return false
}

export function safeNext(next: string | null): string {
  if (!next) return FALLBACK
  // URL parsers strip tabs/newlines, so "/\t/evil.example" would become "//evil.example".
  if (hasControlOrSpace(next)) return FALLBACK
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return FALLBACK
  const firstSegment = next.slice(1).split('/')[0] ?? ''
  if (firstSegment.includes(':')) return FALLBACK
  return next
}
