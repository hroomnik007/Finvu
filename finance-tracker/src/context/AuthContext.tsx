import { flushPendingDeletes, resetPendingDeletes } from '../lib/pendingDelete'
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  type ReactNode,
} from 'react'
import { finishPendingLogout, setAccessToken, setInitializingAuth, tokenUserId } from '../api/client'
import { cancelHeldRequests, releaseRequests } from '../api/bootGate'
import { fastStartUser } from '../lib/fastStart'
import { isLogoutPending, setLogoutPending, useLogoutPending } from '../lib/pendingLogout'
import { resolveTheme, storedThemePreference, type ThemePreference } from '../utils/theme'
import {
  login as apiLogin,
  verifyEmail as apiVerifyEmail,
  register as apiRegister,
  refreshToken,
  getMe,
  deleteAccount as apiDeleteAccount,
  googleLogin as apiGoogleLogin,
  updateUserSettings,
  pinLogin as apiPinLogin,
} from '../api/auth'
import { applyLanguageSetting } from './SettingsContext'
import type { AuthUser } from '../types'
import type { DeleteAccountProof } from '../api/auth'
import { clearUserData, noteSignedInUser, OFFLINE_USER_KEY } from '../lib/userDataReset'
import { resolveStartupFailure } from '../lib/authStartup'
import { kvDel, kvGet, kvSet } from '../lib/kvStore'
import { setServerReachable } from '../lib/connectivity'
import { announceSignIn, announceSignOut, listenForOtherTabs } from '../lib/sessionSync'

interface AuthContextValue {
  user: AuthUser | null
  isAuthenticated: boolean
  isLoading: boolean
  isGuest: boolean
  login: (email: string, password: string, rememberMe?: boolean) => Promise<void>
  verifyEmailAndLogin: (token: string, password: string) => Promise<void>
  loginWithGoogle: (accessToken: string) => Promise<void>
  loginWithPin: (email: string, pin: string) => Promise<void>
  loginWithToken: (user: AuthUser, accessToken: string, sessionId?: string) => void
  register: (email: string, password: string, name: string, gdprConsent: boolean) => Promise<void>
  loginAsGuest: () => void
  logout: () => Promise<void>
  deleteAccount: (proof: DeleteAccountProof) => Promise<void>
  refreshUser: () => Promise<void>
  completeOnboarding: () => Promise<void>
  updateMonthlyEmail: (enabled: boolean) => Promise<void>
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  isAuthenticated: false,
  isLoading: true,
  isGuest: false,
  login: async () => {},
  verifyEmailAndLogin: async () => {},
  loginWithGoogle: async () => {},
  loginWithPin: async () => {},
  loginWithToken: () => {},
  register: async () => {},
  loginAsGuest: () => {},
  logout: async () => {},
  deleteAccount: async () => {},
  refreshUser: async () => {},
  completeOnboarding: async () => {},
  updateMonthlyEmail: async () => {},
})

/**
 * The stored data belongs to one account and the session to another (signed in
 * from elsewhere): start again without it. Never returns, so nothing of the
 * first account can go out in the second one's name.
 */
async function startOver(): Promise<never> {
  try { sessionStorage.removeItem('pin_verified_session') } catch { /* ignore */ }
  await kvDel(OFFLINE_USER_KEY)
  window.location.reload()
  return new Promise<never>(() => {})
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // A start with stored data is signed in from the first frame; initAuth below checks it
  const [user, setUser] = useState<AuthUser | null>(fastStartUser)
  const [isLoading, setIsLoading] = useState(() => !fastStartUser())
  const [isGuest, setIsGuest] = useState(false)

  // Raised by every sign-out: a start-up check still running then must not
  // bring the account back.
  const signOuts = useRef(0)

  const doLogout = useCallback(async (callApi = true) => {
    // Deletes still inside their undo window go out while the session is valid.
    if (callApi) await flushPendingDeletes().catch(() => {})
    else resetPendingDeletes()
    signOuts.current++
    if (callApi && !isGuest) {
      setLogoutPending(true)
      await finishPendingLogout()
    }
    setAccessToken(null)
    setUser(null)
    setIsGuest(false)
    try {
      sessionStorage.removeItem('auth_guest')
    } catch { /* ignore */ }
    clearUserData()
  }, [isGuest])

  useEffect(() => {
    const guestFlag =
      sessionStorage.getItem('auth_guest') === 'true' ||
      localStorage.getItem('auth_guest') === 'true'

    if (guestFlag) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- session bootstrap from storage
      setIsGuest(true)
      setInitializingAuth(false)
      setIsLoading(false)
      return
    }

    let offlineStart = false
    const initAuth = async () => {
      if (isLogoutPending()) {
        // Signed out without a connection: finish that and open nothing.
        offlineStart = false
        clearUserData()
        await finishPendingLogout()
        setInitializingAuth(false)
        setIsLoading(false)
        return
      }
      const startedAt = signOuts.current
      const signedOut = () => signOuts.current !== startedAt
      try {
        let accessToken: string
        try {
          ;({ accessToken } = await refreshToken())
        } catch {
          // A pull-to-refresh reload can land while the previous page load's
          // refresh-token rotation is still in flight, so this request loses
          // the race and 401s even though a valid rotated cookie is about to
          // land. One short retry gives that in-flight rotation time to
          // finish before treating it as a real logged-out session.
          await new Promise((resolve) => setTimeout(resolve, 500))
          ;({ accessToken } = await refreshToken())
        }
        if (signedOut()) { setAccessToken(null); offlineStart = false; return }
        const cached = fastStartUser()
        const owner = tokenUserId(accessToken)
        if (cached && owner && owner !== cached.id) return await startOver()
        setAccessToken(accessToken)
        if (cached && owner) { noteSignedInUser(owner); releaseRequests() }
        const { user: me } = await getMe()
        if (signedOut()) { offlineStart = false; return }
        if (cached && me.id !== cached.id) return await startOver()
        releaseRequests()
        noteSignedInUser(me.id)
        setUser(me)
        if (me.theme) {
          try {
            localStorage.setItem('theme_preference', me.theme)
            document.documentElement.setAttribute('data-theme', resolveTheme(me.theme as ThemePreference))
          } catch { /* ignore */ }
        }
        if (me.language) applyLanguageSetting(me.language)
        offlineStart = false
      } catch (err) {
        // No connection at all (not a rejected session): open the last
        // signed-in account with its cached data; the session is checked
        // again as soon as the device is back online.
        const cached = await resolveStartupFailure(err, {
          readCachedUser: () => kvGet<AuthUser>(OFFLINE_USER_KEY),
          clearUserData,
        })
        if (signedOut()) {
          offlineStart = false
        } else if (cached) {
          offlineStart = true
          setServerReachable(false)
          noteSignedInUser(cached.id)
          releaseRequests()
          setUser(cached)
        } else {
          offlineStart = false
          setUser(null)
        }
      } finally {
        cancelHeldRequests()
        setInitializingAuth(false)
        setIsLoading(false)
      }
    }

    initAuth()
    const onOnline = () => { if (offlineStart) void initAuth() }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [])

  useEffect(() => listenForOtherTabs(), [])

  // A sign-out made without a connection goes out as soon as there is one.
  const logoutPending = useLogoutPending()
  useEffect(() => {
    if (!logoutPending) return
    const retry = () => { void finishPendingLogout() }
    window.addEventListener('online', retry)
    const timer = setInterval(retry, 30_000) // online, but the server didn't answer
    return () => { window.removeEventListener('online', retry); clearInterval(timer) }
  }, [logoutPending])

  // Remember the signed-in user for an offline start.
  useEffect(() => {
    if (user) void kvSet(OFFLINE_USER_KEY, user)
  }, [user])

  useEffect(() => {
    const handler = () => doLogout(false)
    window.addEventListener('auth:logout', handler)
    return () => window.removeEventListener('auth:logout', handler)
  }, [doLogout])

  const startPasswordSession = useCallback((
    { user: me, accessToken, sessionId }: { user: AuthUser; accessToken: string; sessionId?: string },
    rememberMe = false,
  ) => {
    setAccessToken(accessToken)
    noteSignedInUser(me.id)
    setLogoutPending(false)
    announceSignIn(me.id)
    setUser(me)
    setIsGuest(false)
    try {
      if (rememberMe) localStorage.setItem('auth_remember', 'true')
      sessionStorage.removeItem('auth_guest')
      localStorage.removeItem('auth_guest')
      sessionStorage.setItem('just_logged_in', 'true')
      // A full authentication just happened in this tab — PIN quick-unlock isn't needed.
      sessionStorage.setItem('pin_verified_session', 'true')
      if (sessionId) localStorage.setItem('finvu_session_id', sessionId)
      if (me.theme) {
        localStorage.setItem('theme_preference', me.theme)
        document.documentElement.setAttribute('data-theme', resolveTheme(me.theme as ThemePreference))
      }
      if (me.language) applyLanguageSetting(me.language)
    } catch { /* ignore */ }
  }, [])

  const login = useCallback(async (email: string, password: string, rememberMe = false) => {
    startPasswordSession(await apiLogin(email, password), rememberMe)
  }, [startPasswordSession])

  const verifyEmailAndLogin = useCallback(async (token: string, password: string) => {
    startPasswordSession(await apiVerifyEmail(token, password))
  }, [startPasswordSession])

  const loginWithGoogle = useCallback(async (googleAccessToken: string) => {
    const { user: me, accessToken, sessionId } = await apiGoogleLogin(googleAccessToken, storedThemePreference()) as { user: AuthUser; accessToken: string; sessionId?: string }
    setAccessToken(accessToken)
    noteSignedInUser(me.id)
    setLogoutPending(false)
    announceSignIn(me.id)
    setUser(me)
    setIsGuest(false)
    try {
      sessionStorage.removeItem('auth_guest')
      localStorage.removeItem('auth_guest')
      sessionStorage.setItem('just_logged_in', 'true')
      // A full authentication just happened in this tab — PIN quick-unlock isn't needed.
      sessionStorage.setItem('pin_verified_session', 'true')
      if (sessionId) localStorage.setItem('finvu_session_id', sessionId)
      if (me.language) applyLanguageSetting(me.language)
    } catch { /* ignore */ }
  }, [])

  const loginWithPin = useCallback(async (email: string, pin: string) => {
    const { user: me, accessToken, sessionId } = await apiPinLogin(email, pin) as { user: AuthUser; accessToken: string; sessionId?: string }
    setAccessToken(accessToken)
    noteSignedInUser(me.id)
    setLogoutPending(false)
    announceSignIn(me.id)
    setUser(me)
    setIsGuest(false)
    try {
      sessionStorage.removeItem('auth_guest')
      localStorage.removeItem('auth_guest')
      sessionStorage.setItem('just_logged_in', 'true')
      // PIN was just used to authenticate — mark session verified so PinLock doesn't show again
      sessionStorage.setItem('pin_verified_session', 'true')
      if (sessionId) localStorage.setItem('finvu_session_id', sessionId)
      if (me.language) applyLanguageSetting(me.language)
    } catch { /* ignore */ }
  }, [])

  const loginWithToken = useCallback((me: AuthUser, accessToken: string, sessionId?: string) => {
    setAccessToken(accessToken)
    noteSignedInUser(me.id)
    setLogoutPending(false)
    announceSignIn(me.id)
    setUser(me)
    setIsGuest(false)
    try {
      sessionStorage.removeItem('auth_guest')
      localStorage.removeItem('auth_guest')
      sessionStorage.setItem('just_logged_in', 'true')
      // A full authentication just happened in this tab — PIN quick-unlock isn't needed.
      sessionStorage.setItem('pin_verified_session', 'true')
      if (sessionId) localStorage.setItem('finvu_session_id', sessionId)
      if (me.language) applyLanguageSetting(me.language)
    } catch { /* ignore */ }
  }, [])

  const refreshUser = useCallback(async () => {
    try {
      const { user: me } = await getMe()
      noteSignedInUser(me.id)
      setUser(me)
    } catch { /* ignore */ }
  }, [])

  const register = useCallback(async (email: string, password: string, name: string, gdprConsent: boolean) => {
    // Registration now sends verification email; user is NOT logged in yet
    await apiRegister(email, password, name, gdprConsent, storedThemePreference())
  }, [])

  const loginAsGuest = useCallback(() => {
    clearUserData()
    setIsGuest(true)
    setUser(null)
    try { sessionStorage.setItem('auth_guest', 'true') } catch { /* ignore */ }
  }, [])

  const logout = useCallback(async () => {
    await doLogout(true)
    if (!isGuest) announceSignOut()
  }, [doLogout, isGuest])

  const deleteAccount = useCallback(async (proof: DeleteAccountProof) => {
    await apiDeleteAccount(proof)
    await doLogout(false)
    announceSignOut()
  }, [doLogout])

  const completeOnboarding = useCallback(async () => {
    await updateUserSettings({ onboardingComplete: true })
    setUser(prev => prev ? { ...prev, onboardingComplete: true } : prev)
  }, [])

  const updateMonthlyEmail = useCallback(async (enabled: boolean) => {
    await updateUserSettings({ monthlyEmailEnabled: enabled })
    setUser(prev => prev ? { ...prev, monthlyEmailEnabled: enabled } : prev)
  }, [])

  const contextValue = useMemo(() => ({
    user,
    isAuthenticated: !!user || isGuest,
    isLoading,
    isGuest,
    login,
    verifyEmailAndLogin,
    loginWithGoogle,
    loginWithPin,
    loginWithToken,
    register,
    loginAsGuest,
    logout,
    deleteAccount,
    refreshUser,
    completeOnboarding,
    updateMonthlyEmail,
  }), [user, isLoading, isGuest, login, verifyEmailAndLogin, loginWithGoogle, loginWithPin, loginWithToken, register, loginAsGuest, logout, deleteAccount, refreshUser, completeOnboarding, updateMonthlyEmail])

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
