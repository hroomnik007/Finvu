import axios from 'axios'
import { noteRequestOutcome, setServerReachable } from '../lib/connectivity'
import { shouldRefreshOn401 } from './refreshPolicy'
import { sessionConfirmed, waitsForSession } from './bootGate'
import { isLogoutPending, setLogoutPending } from '../lib/pendingLogout'

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3001'

/** Resolve a server-relative asset path (e.g. /uploads/avatars/…) to a full API URL. */
/** Full API URL for a server path, for the few calls that must use native fetch(). */
export function apiUrl(path: string): string {
  return `${BASE_URL}${path}`
}

export function resolveAssetUrl(pathOrUrl: string): string {
  return pathOrUrl.startsWith('/') ? `${BASE_URL}${pathOrUrl}` : pathOrUrl
}

let accessToken: string | null = null
let initializingAuth = true
let sessionUserId: string | null = null

/** The account this tab shows; null while signed out or starting. */
export function setSessionUserId(userId: string | null) {
  sessionUserId = userId
}

export function getSessionUserId(): string | null {
  return sessionUserId
}

/** The account an access token belongs to; null when it can't be read. */
export function tokenUserId(token: string): string | null {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { userId?: unknown }
    return typeof payload.userId === 'string' ? payload.userId : null
  } catch {
    return null
  }
}

export function setAccessToken(token: string | null) {
  accessToken = token
}

export function getAccessToken(): string | null {
  return accessToken
}

export function setInitializingAuth(value: boolean) {
  initializingAuth = value
}

export const apiClient = axios.create({
  baseURL: BASE_URL,
  withCredentials: true,
})

apiClient.interceptors.request.use(async (config) => {
  // Signing in with a sign-out still waiting: finish it first, so that its late
  // answer can't clear the cookie of the new session.
  if (isLogoutPending() && !shouldRefreshOn401(config.url)) await finishPendingLogout()
  if (waitsForSession(config.url)) await sessionConfirmed()
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`
  }
  return config
})

// Single in-flight refresh promise, shared by every caller — the reactive 401
// interceptor below AND any proactive caller (AuthContext.initAuth on boot,
// PullToRefresh triggering a burst of concurrent requests that can all 401 at
// once on an expired token). Whoever asks first starts the POST /api/auth/refresh;
// everyone else just awaits the same promise instead of firing their own request.
// This is what actually prevents the refresh-token rotation race (two concurrent
// refreshes, the loser's token already invalidated by the winner) that used to
// cascade into a full logout.
let refreshPromise: Promise<string> | null = null

// A stalled connection (no answer, no error) must not keep the app on the
// splash screen forever: after this long the request fails like an offline
// one, so app start falls back to the cached account and data.
export const AUTH_REQUEST_TIMEOUT_MS = 15_000

let logoutPromise: Promise<boolean> | null = null

/** Sends the waiting sign-out; true once the server confirmed it. Never rejects. */
export function finishPendingLogout(): Promise<boolean> {
  if (!isLogoutPending()) return Promise.resolve(true)
  // A refresh under way would replace the cookie this request is about to end.
  logoutPromise ??= (refreshPromise ?? Promise.resolve())
    .catch(() => {})
    .then(() => axios.post(`${BASE_URL}/api/auth/logout`, {}, { withCredentials: true, timeout: AUTH_REQUEST_TIMEOUT_MS }))
    .then(() => { setLogoutPending(false); return true }, () => false)
    .finally(() => { logoutPromise = null })
  return logoutPromise
}

export function refreshAccessToken(): Promise<string> {
  if (isLogoutPending()) return Promise.reject(new Error('Signed out'))
  if (refreshPromise) return refreshPromise
  refreshPromise = axios
    .post(`${BASE_URL}/api/auth/refresh`, {}, { withCredentials: true, timeout: AUTH_REQUEST_TIMEOUT_MS })
    .then(({ data }) => {
      const newToken: string = data.accessToken
      const owner = tokenUserId(newToken)
      if (sessionUserId && owner && owner !== sessionUserId) {
        // Another account signed in from another tab. Start over as that account
        // and leave the waiting requests unanswered: sending them would write into
        // it, and failing them would sign it out and clear its data on this device.
        try { sessionStorage.removeItem('pin_verified_session') } catch { /* ignore */ }
        window.location.reload()
        return new Promise<string>(() => {})
      }
      setAccessToken(newToken)
      return newToken
    })
    .catch((err) => {
      setAccessToken(null)
      throw err
    })
    .finally(() => {
      refreshPromise = null
    })
  return refreshPromise
}

apiClient.interceptors.response.use(
  (res) => { setServerReachable(true); return res },
  async (error) => {
    noteRequestOutcome(error)
    const originalRequest = error.config
    if (error.response?.status !== 401 || originalRequest._retry) {
      return Promise.reject(error)
    }
    // Never refresh on the refresh endpoint itself or on a sign-in endpoint,
    // whose 401 is a wrong-credentials answer the caller must see.
    if (!shouldRefreshOn401(originalRequest.url)) {
      return Promise.reject(error)
    }

    originalRequest._retry = true

    try {
      const newToken = await refreshAccessToken()
      originalRequest.headers.Authorization = `Bearer ${newToken}`
      return apiClient(originalRequest)
    } catch (refreshError) {
      if (!initializingAuth) {
        // If PIN lock is enabled, a failed background token refresh (e.g. after
        // returning from an auto-locked background tab) must not clear the
        // session — it should just re-show the PIN screen, not force a full
        // logout/relogin (which was also hammering the login rate limiter).
        const hasPinLock = localStorage.getItem('lock_method') === 'pin'
        window.dispatchEvent(new Event(hasPinLock ? 'auth:pin-lock-required' : 'auth:logout'))
      }
      return Promise.reject(refreshError)
    }
  }
)
