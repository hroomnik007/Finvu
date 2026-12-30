/**
 * Where each visited page was scrolled to, kept per history entry, so Back
 * returns to the same place in a list. The entry gets a small id in
 * history.state; the entries of dialogs and of the Settings detail are left
 * alone (the page under them does not scroll).
 */
const KEY = 'finvuPos'
const FOREIGN = ['finvuModal', 'finvuSettingsDetail']

interface Saved { view: string; top: number }
const saved = new Map<number, Saved>()
let nextId = Date.now()
let pending: Saved | null = null

type State = Record<string, unknown> | null

/** Remembers the scroll of the current history entry. `view` = page and month. */
export function rememberScroll(view: string, top: number): void {
  const state = window.history.state as State
  if (state && FOREIGN.some(k => k in state)) return
  let id = state?.[KEY] as number | undefined
  if (id === undefined) {
    id = ++nextId
    window.history.replaceState({ ...state, [KEY]: id }, '')
  }
  saved.set(id, { view, top })
}

/** `hashchange`: Back / Forward to an entry seen before asks for its place. */
export function noteHistoryMove(): void {
  const id = (window.history.state as State)?.[KEY] as number | undefined
  pending = id === undefined ? null : saved.get(id) ?? null
}

/** The place to return to, handed out once and only for the same view. */
export function takeScroll(view: string): number | null {
  const found = pending
  pending = null
  return found && found.view === view && found.top > 0 ? found.top : null
}
