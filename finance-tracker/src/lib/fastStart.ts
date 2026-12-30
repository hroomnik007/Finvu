import type { QueryClient } from '@tanstack/react-query'
import { holdRequests } from '../api/bootGate'
import type { AuthUser } from '../types'
import { kvGet } from './kvStore'
import { isLogoutPending } from './pendingLogout'
import { hydrateSnapshot, readSnapshot } from './queryPersist'
import { noteCachedUser, OFFLINE_USER_KEY } from './userDataReset'

/** Longer than this and the app starts the usual way. */
const LIMIT_MS = 700

let user: AuthUser | null = null
let updating = false
const listeners = new Set<() => void>()

/** The account whose stored data the app started with; null after a usual start. */
export const fastStartUser = () => user
/** Stored data is on screen and the current one is still on the way. */
export const isUpdating = () => updating

export function subscribeUpdating(l: () => void): () => void {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

export function endUpdating(): void {
  if (!updating) return
  updating = false
  for (const l of listeners) l()
}

function allowed(): boolean {
  try {
    if (sessionStorage.getItem('auth_guest') === 'true' || localStorage.getItem('auth_guest') === 'true') return false
  } catch { return false }
  // The admin and the pages opened from an e-mail have nothing to do with it
  return !isLogoutPending() && !/^#(admin|verify-email|reset-password|register|forgot-password|privacy-policy)/.test(window.location.hash)
}

/**
 * Before the first render: the last signed-in account and its stored data, so
 * the app opens with them at once. AuthContext checks the session meanwhile and
 * requests wait for it (api/bootGate).
 */
export async function prepareFastStart(client: QueryClient, preload: () => Promise<unknown>): Promise<void> {
  if (!allowed()) return
  let late = false
  const work = (async () => {
    const cached = await kvGet<AuthUser>(OFFLINE_USER_KEY)
    if (!cached || typeof cached.id !== 'string') return
    const [snapshot] = await Promise.all([readSnapshot(cached.id), preload().catch(() => {})])
    // Without data there is nothing to show sooner
    if (late || !snapshot || !allowed()) return
    noteCachedUser(cached.id)
    hydrateSnapshot(client, snapshot, cached.id)
    // Shown, but never trusted: the last change may have come after this copy
    void client.invalidateQueries({ refetchType: 'none' })
    holdRequests()
    user = cached
    updating = true
  })().catch(() => { /* the usual start */ })
  await Promise.race([work, new Promise<void>(resolve => { setTimeout(resolve, LIMIT_MS) })])
  late = true
}

/** Test helper. */
export function __resetFastStart(): void {
  user = null
  updating = false
}
