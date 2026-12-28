/**
 * Browser / phone "Back" with a dialog open closes the dialog and nothing
 * else. Every open dialog keeps one same-hash history entry (App.tsx routes on
 * `hashchange`, which such an entry does not fire); Back pops the entry and
 * the top dialog closes, closing it any other way takes its entry back out.
 *
 * Written against a small structural type so the logic is testable without a
 * browser.
 */
export interface HistoryHost {
  /** How many dialog entries the current history entry sits on. */
  depth(): number
  push(depth: number): void
  /** Asynchronous, ends in `onPop` (as history.go does). */
  back(steps: number): void
  /** Runs `fn` after the current render and its effects. */
  defer(fn: () => void): void
}

export function createModalHistory(host: HistoryHost) {
  const open: { close: () => void }[] = []
  // A step back asked for here (not by the user) that has not arrived yet
  let ownBack = false
  let queued = false

  const settle = () => {
    queued = false
    if (ownBack) return
    const depth = host.depth()
    if (depth > open.length) { ownBack = true; host.back(depth - open.length) }
    // A dialog that refused to close (a save is running) gets its entry back
    else for (let d = depth; d < open.length; d++) host.push(d + 1)
  }
  const settleSoon = () => {
    if (queued) return
    queued = true
    host.defer(settle)
  }

  return {
    /** A dialog opened; returns the function to call when it is gone. */
    opened(close: () => void): () => void {
      const entry = { close }
      open.push(entry)
      // Right away (still inside the tap), unless a closing dialog's entry can be reused
      if (!ownBack && host.depth() < open.length) host.push(open.length)
      return () => {
        const i = open.indexOf(entry)
        if (i < 0) return
        open.splice(i, 1)
        settleSoon()
      }
    },
    /** `popstate`. True when it belonged to a dialog and nobody else should act on it. */
    onPop(): boolean {
      if (ownBack) { ownBack = false; settleSoon(); return true }
      const depth = host.depth()
      if (depth < open.length) {
        open[open.length - 1].close()
        settleSoon()
        return true
      }
      // An entry left behind by a dialog that navigated away: step over it
      if (depth > open.length) settleSoon()
      return false
    },
  }
}

const KEY = 'finvuModal'

export const modalHistory = createModalHistory({
  depth: () => (window.history.state as Record<string, number> | null)?.[KEY] ?? 0,
  push: depth => window.history.pushState({ [KEY]: depth }, ''),
  back: steps => window.history.go(-steps),
  defer: fn => { setTimeout(fn, 0) },
})

// Capture phase: runs before the page's own popstate listeners (Settings detail)
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', e => {
    if (modalHistory.onPop()) e.stopImmediatePropagation()
  }, true)
}
