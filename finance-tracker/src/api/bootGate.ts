// A start with the last account's stored data shows the app before the server
// has confirmed the session. Requests made meanwhile wait here, so that none
// goes out without a token or for an account that turns out to be another one.
import { CanceledError } from 'axios'
import { shouldRefreshOn401 } from './refreshPolicy'

let gate: { open: () => void; cancel: () => void; passed: Promise<void> } | null = null

export function holdRequests(): void {
  if (gate) return
  let open = () => {}
  let cancel = () => {}
  const passed = new Promise<void>((resolve, reject) => {
    open = resolve
    cancel = () => reject(new CanceledError('No session'))
  })
  passed.catch(() => { /* nobody was waiting */ })
  gate = { open, cancel, passed }
}

/** The session is valid (or there is no connection to check it with). */
export function releaseRequests(): void {
  gate?.open()
  gate = null
}

/** No session after all: the waiting requests end as cancelled. */
export function cancelHeldRequests(): void {
  gate?.cancel()
  gate = null
}

export function sessionConfirmed(): Promise<void> {
  return gate?.passed ?? Promise.resolve()
}

/** The sign-in calls themselves and the check of the account go through. */
export function waitsForSession(url: string | undefined): boolean {
  return shouldRefreshOn401(url) && !/\/api\/auth\/me(\?|$)/.test(url ?? '')
}
