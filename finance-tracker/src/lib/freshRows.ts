// Rows added a moment ago, lit for a short while. The row changes its id when
// the server confirms it, so the time of adding goes along with it.
export const FRESH_MS = 1800

const added = new Map<string, number>()

export function markFresh(id: string, at = Date.now()): void {
  added.set(id, at)
}

/** The server's id of a row that was shown before it was saved. */
export function moveFresh(from: string, to: string): void {
  const at = added.get(from)
  added.delete(from)
  if (at !== undefined) added.set(to, at)
}

/** How long ago the row was added; null once it no longer counts as new. */
export function freshAge(id: string | undefined, now = Date.now()): number | null {
  const at = id === undefined ? undefined : added.get(id)
  if (at === undefined) return null
  if (now - at < FRESH_MS) return now - at
  added.delete(id!)
  return null
}
