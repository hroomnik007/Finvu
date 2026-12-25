// "Signed out here, but the server doesn't know yet." Set before the sign-out
// request and cleared once the server confirms it or someone signs in. While it
// is set the refresh cookie must not open the account again (client.ts,
// AuthContext), also after the app is closed and opened.
import { useSyncExternalStore } from 'react'

const KEY = 'finvu_logout_pending'
const listeners = new Set<() => void>()
// Fallback for a browser that refuses localStorage.
let inMemory = false

export function isLogoutPending(): boolean {
  try { return localStorage.getItem(KEY) === '1' } catch { return inMemory }
}

export function setLogoutPending(pending: boolean): void {
  inMemory = pending
  try {
    if (pending) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch { /* inMemory holds it */ }
  for (const l of listeners) l()
}

function subscribe(l: () => void): () => void {
  listeners.add(l)
  window.addEventListener('storage', l) // changed by another tab
  return () => {
    listeners.delete(l)
    window.removeEventListener('storage', l)
  }
}

export function useLogoutPending(): boolean {
  return useSyncExternalStore(subscribe, isLogoutPending)
}
