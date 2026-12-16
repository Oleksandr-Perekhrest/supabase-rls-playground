export const FEED_PAGE = 8

export type LiveEntry = { id: string; actorName: string; text: string }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function departureTime(iso: string, now: Date): string {
  const at = new Date(iso)
  if (now.getTime() - at.getTime() < 60_000) return 'NOW'
  const sameDay =
    at.getFullYear() === now.getFullYear() && at.getMonth() === now.getMonth() && at.getDate() === now.getDate()
  if (sameDay) return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
  return `${at.getDate()} ${MONTHS[at.getMonth()]}`
}

export function entryStatus(entry: { succeeded: boolean }): 'DONE' | 'DENIED' {
  return entry.succeeded ? 'DONE' : 'DENIED'
}
