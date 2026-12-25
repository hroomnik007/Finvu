// Tabs of one browser share the refresh cookie but keep their own account in
// memory. When someone signs out or another account signs in, the other tabs are
// told, so none of them goes on showing or using the previous account.
import { getSessionUserId, setAccessToken } from '../api/client'

type Message = { type: 'signed-in'; userId: string } | { type: 'signed-out' }

let channel: BroadcastChannel | null = null
try { channel = new BroadcastChannel('finvu_session') } catch { /* not supported: the check in refreshAccessToken remains */ }

/** Whether a tab signed in as `current` must start over after `message`. */
export function mustReload(message: Message, current: string | null): boolean {
  if (!current) return false
  return message.type === 'signed-out' || message.userId !== current
}

export const announceSignIn = (userId: string) => channel?.postMessage({ type: 'signed-in', userId } satisfies Message)
export const announceSignOut = () => channel?.postMessage({ type: 'signed-out' } satisfies Message)

/** Starts listening; returns a stop function. The reload only reads the session, it never signs anyone out. */
export function listenForOtherTabs(reload: () => void = () => window.location.reload()): () => void {
  const onMessage = (e: MessageEvent<Message>) => {
    if (!mustReload(e.data, getSessionUserId())) return
    setAccessToken(null)
    try { sessionStorage.removeItem('pin_verified_session') } catch { /* ignore */ }
    reload()
  }
  channel?.addEventListener('message', onMessage)
  return () => channel?.removeEventListener('message', onMessage)
}
