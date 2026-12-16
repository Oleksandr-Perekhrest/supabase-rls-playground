// One id per page load (a tab), one per browser (localStorage). Neither is a secret: both only
// label live signals and presence, which are cosmetic.
export const TAB_ID: string = crypto.randomUUID()

const KEY = 'live.clientId'
let fallback: string | null = null

export function clientId(storage: Storage | null): string {
  try {
    const stored = storage?.getItem(KEY)
    if (stored) return stored
    if (storage) {
      const id = crypto.randomUUID()
      storage.setItem(KEY, id)
      return id
    }
  } catch {
    // storage blocked (private mode, disabled cookies): fall back to one id per page load
  }
  fallback ??= crypto.randomUUID()
  return fallback
}

// Reading window.localStorage itself can throw when storage is blocked.
export function browserStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}
