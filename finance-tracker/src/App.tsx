import { useState, useEffect, useRef, useCallback, startTransition, lazy, Suspense } from 'react'
import { smoothFolds } from './utils/smoothFold'
import { PersonColorsProvider } from './components/PersonColorsProvider'
import { modalStack } from './utils/modalA11y'
import { useQueryClient } from '@tanstack/react-query'
import { BottomNav } from './components/BottomNav'
import { Topbar } from './components/Topbar'
import { GlobalFAB, type FabLaunch } from './components/GlobalFAB'
import { requestPageAdd } from './utils/addFormEvents'
import { ExpenseTabs } from './components/ExpenseTabs'
import { EXPENSE_MENU_PAGES } from './utils/bottomNav'
import { takePendingIntent, takeSharedFile } from './utils/shareIntent'
import { loadMonthPick, loadYearPick, saveMonthPick, saveYearPick } from './utils/viewPick'
import { PullToRefresh } from './components/PullToRefresh'
import { ToastContainer } from './components/ToastContainer'
import { OfflineStatus, OfflineSync } from './components/OfflineStatus'
import { LoginPage } from './pages/Login'
import {
  AnnualPage, CategoriesPage, Dashboard, FixedExpensesPage, HouseholdPage, IncomePage, MonthClosePage,
  pagePreloads, SavingsPage, SearchPage, SettingsPage, VariableExpensesPage,
} from './pages/lazyPages'
import { whenIdle } from './utils/preloadable'
import { ShellProvider, type Shell } from './context/ShellContext'
import { PageHead } from './components/PageHead'
import { useIsDesktop } from './hooks/useIsDesktop'
import { useMonthPrefetch } from './hooks/useMonthPrefetch'
import { firstMonthOf, monthIndex, stepMonth } from './utils/monthRange'
import { slideDirection } from './utils/pageOrder'
import { noteHistoryMove } from './utils/scrollMemory'

// Pages are lazy-loaded so the entry chunk stays small (recharts, xlsx and
// admin code load on demand); workbox precaches the chunks for offline use.
import type { ProfileOrigin } from './pages/Profile'
const ProfileModal = lazy(() => import('./pages/Profile').then(m => ({ default: m.ProfileModal })))
const AdminPage = lazy(() => import('./pages/Admin').then(m => ({ default: m.AdminPage })))
const RegisterPage = lazy(() => import('./pages/Register').then(m => ({ default: m.RegisterPage })))
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPassword').then(m => ({ default: m.ForgotPasswordPage })))
const ResetPasswordPage = lazy(() => import('./pages/ResetPassword').then(m => ({ default: m.ResetPasswordPage })))
const VerifyEmailPage = lazy(() => import('./pages/VerifyEmail').then(m => ({ default: m.VerifyEmailPage })))
const PrivacyPolicyPage = lazy(() => import('./pages/PrivacyPolicy').then(m => ({ default: m.PrivacyPolicyPage })))
// Opened rarely (share-sheet import, first-run budget), so kept out of the entry chunk
const CsvImportModal = lazy(() => import('./components/CsvImportModal').then(m => ({ default: m.CsvImportModal })))
const BudgetTemplateModal = lazy(() => import('./components/BudgetTemplateModal').then(m => ({ default: m.BudgetTemplateModal })))
import { useBudgetTemplate, isBudgetTemplateDismissed, dismissBudgetTemplate } from './hooks/useBudgetTemplate'
import { PinLock } from './components/PinLock'
import { PinSetupModal } from './components/PinSetupModal'
import { apiErrorMessage } from './utils/apiError'
import { PinLockProvider, usePinLockContext } from './context/PinLockContext'
import { useToast } from './hooks/useToast'
import { useTranslation } from './i18n'
import { subscribeAchievementUnlocks } from './utils/achievementEvents'
import { getAchievementMeta } from './data/achievements'
import { useAuth } from './context/AuthContext'
import { useSettingsContext } from './context/SettingsContext'
import { useVariableExpenses } from './hooks/useVariableExpenses'
import { useIncomes } from './hooks/useIncomes'
import { fetchIncomes, incomeQueryKey } from './hooks/useIncomes'
import { fetchVariableExpenses, variableExpenseQueryKey } from './hooks/useVariableExpenses'
import { fetchFixedExpenses, fixedExpenseQueryKey, useFixedExpenses } from './hooks/useFixedExpenses'
import { useFixedExpenseNotifications } from './hooks/useFixedExpenseNotifications'
import { useAppBadge } from './hooks/useAppBadge'
import { fetchCategoriesData } from './hooks/useCategories'
import { fetchSavingsData } from './hooks/useSavings'
import { fetchHouseholdData, fetchHouseholdMonth, householdMonthKey, householdQueryKey } from './hooks/useHousehold'
import { PWAUpdateBanner } from './components/PWAUpdateBanner'
import { CommandPalette } from './components/CommandPalette'
import { updateUserSettings, sessionCheck } from './api/auth'
import { trackingStartOf } from './utils/trackingStart'
import { forgetPickedColors, resolveTheme, type ThemePreference } from './utils/theme'

// Initialize appearance preferences from localStorage before first render
;(() => {
  try {
    const html = document.documentElement
    const isMobile = window.innerWidth < 768
    const compactKey = isMobile ? 'finvu_compact_mobile' : 'finvu_compact_desktop'
    const compactDefault = isMobile ? 'true' : 'false'
    const compact = JSON.parse(localStorage.getItem(compactKey) ?? compactDefault) as boolean
    const theme = (localStorage.getItem('theme_preference') ?? 'dark') as ThemePreference
    const resolvedTheme = resolveTheme(theme)
    forgetPickedColors()
    html.classList.toggle('compact', compact)
    html.setAttribute('data-theme', resolvedTheme)
    html.classList.add(resolvedTheme)
  } catch { /* ignore */ }
})()

export type Page =
  | 'dashboard'
  | 'income'
  | 'variable-expenses'
  | 'fixed-expenses'
  | 'categories'
  | 'settings'
  | 'household'
  | 'savings'
  | 'search'
  | 'annual'
  | 'month-close'

const VALID_PAGES: Page[] = ['dashboard', 'income', 'variable-expenses', 'fixed-expenses', 'categories', 'settings', 'household', 'savings', 'search', 'annual', 'month-close']

const PAGE_OWN_ADD_FORM: Page[] = ['income', 'variable-expenses', 'fixed-expenses', 'categories']

function getPageFromHash(): Page {
  const hash = window.location.hash.slice(1).split('?')[0] as Page
  return VALID_PAGES.includes(hash) ? hash : 'dashboard'
}

function App() {
  const { isAuthenticated, isLoading, logout, user } = useAuth()
  const { settings } = useSettingsContext()
  const queryClient = useQueryClient()
  const now = new Date()
  const { variableExpenses: allVariableExpenses } = useVariableExpenses(now.getMonth() + 1, now.getFullYear())
  const { incomes: allIncomes } = useIncomes(now.getMonth() + 1, now.getFullYear())
  // Native OS reminders for fixed expenses due today. Reads the Settings toggle
  // (getNotificationsEnabled → localStorage); fires at most once per expense per day.
  const { fixedExpenses: allFixedExpensesForNotif } = useFixedExpenses(now.getMonth() + 1, now.getFullYear())
  useFixedExpenseNotifications(allFixedExpensesForNotif, isAuthenticated)
  // Fixed payments due today as a number on the installed app's icon
  useAppBadge()
  const [page, setPage] = useState<Page>(getPageFromHash)
  // A tap: the page on screen stays (and the screen answers) until the new one is drawn
  const navigate = useCallback((next: Page) => startTransition(() => setPage(next)), [])
  const [headSlot, setHeadSlot] = useState<HTMLElement | null>(null)
  type AuthPage = 'login' | 'register' | 'forgot-password' | 'reset-password' | 'verify-email' | 'privacy-policy'

  function getAuthPageFromHash(): AuthPage {
    const hash = window.location.hash
    if (hash === '#register') return 'register'
    if (hash === '#forgot-password') return 'forgot-password'
    if (hash === '#privacy-policy') return 'privacy-policy'
    if (hash.startsWith('#verify-email')) return 'verify-email'
    if (hash.startsWith('#reset-password')) return 'reset-password'
    return 'login'
  }

  const [authPage, setAuthPage] = useState<AuthPage>(getAuthPageFromHash)
  const [dashView, setDashView] = useState<'personal' | 'family'>(() =>
    (localStorage.getItem('finvu_dashboard_view') as 'personal' | 'family') || 'family'
  )
  const { toasts, showToast } = useToast()
  const { t } = useTranslation()

  useEffect(() => {
    if (!isAuthenticated) return
    return subscribeAchievementUnlocks(keys => {
      for (const key of keys) {
        const meta = getAchievementMeta(key)
        const name = meta ? t.achievements.items[meta.i18nKey].name : key
        showToast(name, { variant: 'achievement' })
      }
    })
  }, [isAuthenticated, t, showToast])

  const { locked, lockMethod, verifyPin, pinLength, outdatedPin, clearOutdatedPin, setupPin } = usePinLockContext()
  const needsBudgetTemplate = useBudgetTemplate()
  const [showBudgetTemplate, setShowBudgetTemplate] = useState(false)
  // The budget template is an optional step of the "Prvé kroky" checklist while
  // the account is still onboarding and the offer was neither applied nor
  // dismissed on this device (keyed by user id, never carried to another account).
  const [templateDismissedFor, setTemplateDismissedFor] = useState<string | null>(null)
  const budgetTemplateOffered = !!user && needsBudgetTemplate &&
    templateDismissedFor !== user.id && !isBudgetTemplateDismissed(user.id)
  const handleDismissBudgetTemplate = () => {
    if (user) { dismissBudgetTemplate(user.id); setTemplateDismissedFor(user.id) }
    setShowBudgetTemplate(false)
  }
  const [isProfileOpen, setIsProfileOpen] = useState(false)
  const [profileOrigin, setProfileOrigin] = useState<ProfileOrigin | null>(null)
  const isDesktop = useIsDesktop()
  const [cmdPaletteOpen, setCmdPaletteOpen] = useState(false)
  const [fabTrigger, setFabTrigger] = useState(0)
  const [savingsFabTrigger, setSavingsFabTrigger] = useState(0)
  // Home-screen shortcut / share sheet launch, acted on once signed in.
  const [fabLaunch, setFabLaunch] = useState<FabLaunch | null>(null)
  const [sharedFile, setSharedFile] = useState<File | null>(null)
  const [postLoginReady, setPostLoginReady] = useState(0)

  // Global ripple effect for .btn-primary and .ripple-btn
  useEffect(() => {
    const handler = (e: PointerEvent) => {
      const btn = (e.target as Element).closest('.btn-primary, .ripple-btn')
      if (!btn) return
      const rect = btn.getBoundingClientRect()
      const ripple = document.createElement('span')
      ripple.className = 'ripple'
      const size = Math.max(rect.width, rect.height) * 2
      ripple.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - rect.left - size / 2}px;top:${e.clientY - rect.top - size / 2}px;`
      btn.appendChild(ripple)
      ripple.addEventListener('animationend', () => ripple.remove(), { once: true })
    }
    document.addEventListener('pointerdown', handler)
    return () => document.removeEventListener('pointerdown', handler)
  }, [])

  const hasNavigated = useRef(false)

  useEffect(() => {
    if (isAuthenticated && !isLoading && !hasNavigated.current) {
      if (sessionStorage.getItem('just_logged_in') === 'true') {
        sessionStorage.removeItem('just_logged_in')
        hasNavigated.current = true

        const loginDate = new Date()
        const m = loginDate.getMonth() + 1
        const y = loginDate.getFullYear()
        const trackingStart = trackingStartOf(user)
        const startPage = getPageFromHash()
        let cancelled = false

        const doNavigate = () => {
          if (cancelled) return
          // The person opened something while the data was loading: leave them there
          if (getPageFromHash() !== startPage || modalStack.size() > 0) {
            setPostLoginReady(v => v + 1)
            return
          }
          const target = (user?.defaultPage ?? settings.defaultPage ?? 'dashboard') as Page
          const dest = VALID_PAGES.includes(target) ? target : 'dashboard'
          setPage(dest)
          window.location.hash = dest
          setPostLoginReady(v => v + 1)
        }

        const runPrefetch = async () => {
          // Flush pre-auth empty cache before anything else so stale [] responses are gone
          queryClient.invalidateQueries()

          // Verify session cookie is established before prefetching
          try {
            const { valid } = await sessionCheck()
            if (!valid) { doNavigate(); return }
          } catch {
            doNavigate()
            return
          }

          const prefetches = [
            queryClient.prefetchQuery({ queryKey: incomeQueryKey(m, y, trackingStart), queryFn: () => fetchIncomes(m, y, trackingStart) }),
            queryClient.prefetchQuery({ queryKey: variableExpenseQueryKey(m, y), queryFn: () => fetchVariableExpenses(m, y) }),
            queryClient.prefetchQuery({ queryKey: fixedExpenseQueryKey(m, y, trackingStart), queryFn: () => fetchFixedExpenses(m, y, trackingStart) }),
            queryClient.prefetchQuery({ queryKey: ['categories'], queryFn: fetchCategoriesData }),
            queryClient.prefetchQuery({ queryKey: ['savings'], queryFn: fetchSavingsData }),
            ...(user?.household_enabled && user?.household_id
              ? [queryClient.prefetchQuery({ queryKey: householdQueryKey(), queryFn: fetchHouseholdData })]
              : []),
          ]

          await Promise.all(prefetches.map(p => p.catch(() => {})))
          doNavigate()
        }

        runPrefetch()
        return () => { cancelled = true }
      }
    }
  }, [isAuthenticated, isLoading, user, settings, queryClient])

  useEffect(() => {
    // Keep a query on the same page (#savings?id=… opened from Domácnosť), the page
    // reads it once it has loaded
    if (isAuthenticated && window.location.hash.slice(1).split('?')[0] !== page) window.location.hash = page
  }, [page, isAuthenticated])

  // Shortcut or share launch: wait for the post-login navigation, then open the
  // right page or modal. A shared amount only prefills the form.
  useEffect(() => {
    if (!isAuthenticated || isLoading || sessionStorage.getItem('just_logged_in') === 'true') return
    const intent = takePendingIntent()
    if (!intent) return
    if (intent.kind === 'annual') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- consumes a one-shot launch intent from sessionStorage
      setPage('annual')
    } else if (intent.kind === 'add-income') {
      setPage('income')
      setFabLaunch({ id: Date.now(), type: 'income' })
    } else if (intent.kind === 'add-expense') {
      setPage('variable-expenses')
      setFabLaunch({ id: Date.now(), type: 'variable', amount: intent.amount, note: intent.note })
    } else if (intent.kind === 'import-file') {
      void takeSharedFile().then(file => { if (file) setSharedFile(file) })
    }
  }, [isAuthenticated, isLoading, postLoginReady])

  useEffect(() => {
    const handler = () => {
      noteHistoryMove()
      setPage(getPageFromHash())
      if (!isAuthenticated) setAuthPage(getAuthPageFromHash())
    }
    window.addEventListener('hashchange', handler)
    return () => window.removeEventListener('hashchange', handler)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated])

  useEffect(smoothFolds, [])

  // Keyboard shortcuts (listed in the command palette): N new expense,
  // P new income, / opens Hľadať (Topbar).
  // Outside text fields and open dialogs.
  const shortcutRef = useRef({ page })
  useEffect(() => { shortcutRef.current = { page } })
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
      const key = e.key.toLowerCase()
      if (key !== 'n' && key !== 'p') return
      e.preventDefault()
      const { page: current } = shortcutRef.current
      // On its own page the page's form opens (it carries the CSV import)
      if ((key === 'n' && current === 'variable-expenses') || (key === 'p' && current === 'income')) requestPageAdd()
      else setFabLaunch({ id: Date.now(), type: key === 'p' ? 'income' : 'variable' })
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setCmdPaletteOpen(open => !open)
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [])

  // A month picked in the top bar or the Príjmy year card holds only on the page
  // it was picked on: any move to another page (and back) shows the current
  // month again (owner, 2026-12-09). `onPage` lets the month close open a past
  // month on Prehľad.
  const [monthPick, setMonthPick] = useState(() => loadMonthPick(page))
  useEffect(() => { saveMonthPick(monthPick) }, [monthPick])
  // The year of Ročný prehľad follows the same rule
  const [yearPick, setYearPick] = useState(() => page === 'annual' ? loadYearPick(now.getFullYear()) : null)
  useEffect(() => { saveYearPick(yearPick) }, [yearPick])
  const [pickPage, setPickPage] = useState<Page>(page)
  const [slide, setSlide] = useState<Shell['slide']>(0)
  if (pickPage !== page) {
    setPickPage(page)
    setSlide(slideDirection(pickPage, page))
    if (monthPick && monthPick.page !== page) setMonthPick(null)
    if (page !== 'annual') setYearPick(null)
  }
  const pick = monthPick && monthPick.page === page ? monthPick : null
  const month = pick?.month ?? now.getMonth() + 1
  const year = pick?.year ?? now.getFullYear()
  const handleMonthChange = (m: number, y: number, onPage: Page = page) => {
    setMonthPick(m === now.getMonth() + 1 && y === now.getFullYear() ? null : { page: onPage, month: m, year: y })
  }

  const householdEnabled = user?.household_enabled ?? false

  // Pages loaded ahead: their code and the lists they start with
  const userId = user?.id
  const savingsEnabled = user?.savings_enabled ?? false
  const trackingStart = trackingStartOf(user)
  const householdId = householdEnabled ? user?.household_id : null
  useEffect(() => {
    if (!userId) return
    return whenIdle([
      ...pagePreloads,
      () => queryClient.prefetchQuery({ queryKey: ['categories'], queryFn: fetchCategoriesData }),
      () => queryClient.prefetchQuery({ queryKey: fixedExpenseQueryKey(undefined, undefined, trackingStart, 'personal', true), queryFn: () => fetchFixedExpenses(undefined, undefined, trackingStart, 'personal', true) }),
      ...(savingsEnabled ? [() => queryClient.prefetchQuery({ queryKey: ['savings'], queryFn: fetchSavingsData })] : []),
      ...(householdId ? [
        () => queryClient.prefetchQuery({ queryKey: householdQueryKey(), queryFn: fetchHouseholdData }),
        () => {
          const today = new Date()
          const [m, y] = [today.getMonth() + 1, today.getFullYear()]
          return queryClient.prefetchQuery({ queryKey: householdMonthKey(householdId, m, y), queryFn: () => fetchHouseholdMonth(householdId, m, y) })
        },
      ] : []),
    ])
  }, [userId, trackingStart, savingsEnabled, householdId, queryClient])

  const firstMonth = firstMonthOf(user)
  const canPrev = monthIndex(month, year) > monthIndex(firstMonth.month, firstMonth.year)
  const prefetchMonth = useMonthPrefetch({ page, month, year, canPrev, scope: dashView })

  useEffect(() => {
    if (!isLoading && user && !householdEnabled && dashView === 'family') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- keeps the persisted view (localStorage) in sync
      setDashView('personal')
      localStorage.removeItem('finvu_dashboard_view')
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [householdEnabled, isLoading, user])

  useEffect(() => {
    if (!isLoading && user && householdEnabled && !localStorage.getItem('finvu_dashboard_view')) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- default view depends on the persisted preference
      setDashView('family')
    }
  }, [householdEnabled, isLoading, user])

  const handleDashViewChange = (v: 'personal' | 'family') => {
    setDashView(v)
    localStorage.setItem('finvu_dashboard_view', v)
  }

  const handleToggleTheme = () => {
    const current = document.documentElement.getAttribute('data-theme') as 'dark' | 'light'
    const next = current === 'dark' ? 'light' : 'dark'
    localStorage.setItem('theme_preference', next)
    document.documentElement.setAttribute('data-theme', next)
    updateUserSettings({ theme: next }).catch(() => {})
  }

  // Keep data-theme in sync with the OS preference while "system" is selected
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const handler = () => {
      const pref = (localStorage.getItem('theme_preference') ?? 'dark') as ThemePreference
      if (pref === 'system') {
        document.documentElement.setAttribute('data-theme', resolveTheme('system'))
      }
    }
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  const handleLogout = async () => {
    hasNavigated.current = false
    setPage('dashboard')
    setIsProfileOpen(false)
    window.location.hash = ''
    await logout()
    setAuthPage('login')
  }

  if (isLoading) {
    return (
      <div style={{ minHeight: '100svh', backgroundColor: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: 36, height: 36, borderRadius: '50%', border: '3px solid var(--border)', borderTopColor: 'var(--violet)', animation: 'spin 0.8s linear infinite' }} />
      </div>
    )
  }

  const getTokenFromHash = () => {
    const query = window.location.hash.split('?')[1] ?? ''
    return new URLSearchParams(query).get('token') ?? ''
  }

  function goAuthPage(p: AuthPage) {
    setAuthPage(p)
    // Token pages keep their own hash; the rest get one so links and Back work
    if (p !== 'reset-password' && p !== 'verify-email') window.location.hash = p
  }

  if (!isAuthenticated) {
    return (
      <Suspense fallback={null}>
        <ToastContainer toasts={toasts} />
        {authPage === 'register' && (
          <RegisterPage
            onNavigateLogin={() => goAuthPage('login')}
            onNavigatePrivacyPolicy={() => goAuthPage('privacy-policy')}
          />
        )}
        {authPage === 'forgot-password' && (
          <ForgotPasswordPage onNavigateLogin={() => goAuthPage('login')} />
        )}
        {authPage === 'reset-password' && (
          <ResetPasswordPage
            token={getTokenFromHash()}
            onNavigateLogin={() => goAuthPage('login')}
          />
        )}
        {authPage === 'verify-email' && (
          <VerifyEmailPage
            token={getTokenFromHash()}
            onNavigateLogin={() => goAuthPage('login')}
            onNavigateForgotPassword={() => goAuthPage('forgot-password')}
          />
        )}
        {authPage === 'privacy-policy' && <PrivacyPolicyPage />}
        {authPage === 'login' && (
          <LoginPage
            onNavigateRegister={() => goAuthPage('register')}
            onNavigateForgotPassword={() => goAuthPage('forgot-password')}
          />
        )}
      </Suspense>
    )
  }

  // "Pridať" in the top bar and "+" in the phone's nav do the same: a page with its
  // own add form opens it (only its type, with the CSV import); elsewhere the
  // shared form with the type switch opens, a one-off expense by default
  const addHere = () => {
    if (page === 'savings') setSavingsFabTrigger(v => v + 1)
    else if (PAGE_OWN_ADD_FORM.includes(page)) requestPageAdd()
    else setFabTrigger(v => v + 1)
  }

  const topbar = (
    <Topbar
      page={page}
      month={month}
      year={year}
      onMonthChange={handleMonthChange}
      dashView={dashView}
      onDashViewChange={handleDashViewChange}
      onOpenProfile={origin => { setProfileOrigin(origin ?? null); setIsProfileOpen(true) }}
      onOpenAdd={addHere}
      onNavigate={navigate}
      onToggleTheme={handleToggleTheme}
      isDesktop={isDesktop}
      slotRef={setHeadSlot}
    />
  )
  const head = (
    <>
      {topbar}
      <OfflineStatus />
      {!isDesktop && EXPENSE_MENU_PAGES.includes(page) && <ExpenseTabs current={page} onChange={navigate} />}
    </>
  )
  const shell: Shell = {
    page, month, year, slide, canPrev,
    // Phones: every page shows the header itself, on top of what it scrolls (PageHead)
    head: isDesktop ? null : head,
    headSlot: isDesktop ? headSlot : null,
    onStep: step => { const next = stepMonth(month, year, step); handleMonthChange(next.month, next.year) },
    onAim: prefetchMonth,
  }

  return (
    // relative: keeps absolutely placed content (screen-reader captions) inside
    // the shell, so it can't make the document scroll and push the top bar away
    <div style={{
      position: 'relative',
      display: 'flex',
      height: '100svh',
      width: '100vw',
      overflow: 'hidden',
      background: 'var(--aurora-bg-image)',
    }}>
      <PWAUpdateBanner />
      {locked && lockMethod === 'pin' && (
        <PinLock
          length={pinLength}
          onVerify={verifyPin}
          onFallbackToLogin={handleLogout}
        />
      )}
      {/* Unlocked with an older 4-digit PIN: a new one has to be chosen now */}
      <PinSetupModal
        open={outdatedPin !== null && !locked}
        required
        onClose={clearOutdatedPin}
        onSetPin={async pin => {
          try {
            await setupPin(pin, undefined, outdatedPin ?? undefined)
          } catch (err) {
            // Don't hold the app back; the next unlock asks again
            showToast(apiErrorMessage(err, t.common.saveFailed, t), { variant: 'error' })
            clearOutdatedPin()
            throw err
          }
        }}
      />
      <ToastContainer toasts={toasts} />

      <CommandPalette
        open={cmdPaletteOpen}
        onClose={() => setCmdPaletteOpen(false)}
        onNavigate={(p) => { navigate(p); setCmdPaletteOpen(false) }}
        onAdd={(type) => { setPage(type === 'income' ? 'income' : 'variable-expenses'); setCmdPaletteOpen(false) }}
        onToggleTheme={() => { handleToggleTheme(); setCmdPaletteOpen(false) }}
        transactions={[
          ...allVariableExpenses.map(t => ({ id: t.id ?? '', label: t.note || '—', amount: -t.amount, date: t.date, type: 'expense' as const })),
          ...allIncomes.map(i => ({ id: i.id ?? '', label: i.label, amount: i.amount, date: i.date, type: 'income' as const })),
        ]}
        onTransactionNavigate={(type) => { setPage(type === 'income' ? 'income' : 'variable-expenses'); setCmdPaletteOpen(false) }}
      />

      {/* Main content column */}
      <main style={{
        flex: 1,
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        background: 'transparent',
      }}>
        <OfflineSync />
        {isDesktop && head}
        <ShellProvider value={shell}>
        <PullToRefresh onRefresh={() => queryClient.refetchQueries()}>
          <Suspense fallback={<div style={{ flex: 1, overflowY: 'auto' }}><PageHead top={0} side={0} /></div>}>
          {page === 'dashboard' && (
            <Dashboard
              month={month} year={year} onNavigate={navigate} dashView={dashView}
              onMonthChange={(m, y) => handleMonthChange(m, y, 'dashboard')}
              budgetTemplateOffer={budgetTemplateOffered ? {
                onOpen: () => setShowBudgetTemplate(true),
                onDismiss: handleDismissBudgetTemplate,
              } : undefined}
            />
          )}
          {page === 'income' && (
            <IncomePage month={month} year={year} />
          )}
          {page === 'variable-expenses' && (
            <VariableExpensesPage month={month} year={year} showToast={showToast} />
          )}
          {page === 'fixed-expenses' && (
            <FixedExpensesPage month={month} year={year} />
          )}
          {page === 'categories' && <CategoriesPage showToast={showToast} onNavigate={navigate} />}
          {/* Search always offers the household's members as a filter (no Moje / Rodinné switch here) */}
          {page === 'search' && <SearchPage scope={householdEnabled ? 'family' : 'personal'} />}
          {page === 'annual' && <AnnualPage scope={dashView} year={yearPick ?? now.getFullYear()} onYearChange={setYearPick} />}
          {page === 'month-close' && <MonthClosePage onNavigate={navigate} onMonthChange={handleMonthChange} />}
          {(page === 'settings' || page === 'household') && (
            <div style={{ flex: 1, overflowY: 'auto' }}>
              {page === 'settings' && <PageHead top={0} side={0} />}
              <div style={{ padding: `20px calc(20px + var(--page-inset, 0px))`, minHeight: '100%' }}>
                {page === 'settings' && <SettingsPage />}
                {page === 'household' && <HouseholdPage month={month} year={year} showToast={showToast} />}
              </div>
            </div>
          )}
          {page === 'savings' && <SavingsPage openAddTrigger={savingsFabTrigger} />}
          </Suspense>
        </PullToRefresh>
        </ShellProvider>
      </main>

      {/* Global FAB — mobile circle button + shared add modal */}
      <GlobalFAB
        month={month}
        year={year}
        showToast={showToast}
        currentPage={page}
        openTrigger={fabTrigger}
        launch={fabLaunch}
      />

      {/* camt.053 file handed over by the share sheet */}
      {sharedFile && (
        <Suspense fallback={null}>
          <CsvImportModal open initialFile={sharedFile} onClose={() => setSharedFile(null)} />
        </Suspense>
      )}

      {/* Mobile bottom nav */}
      {!isDesktop && <BottomNav current={page} onChange={navigate} onAdd={addHere} />}

      {showBudgetTemplate && (
        <Suspense fallback={null}>
          <BudgetTemplateModal
            onComplete={handleDismissBudgetTemplate}
            onClose={() => setShowBudgetTemplate(false)}
          />
        </Suspense>
      )}

      {isProfileOpen && (
        <Suspense fallback={null}>
          <ProfileModal origin={profileOrigin} onClose={() => setIsProfileOpen(false)} onLogout={handleLogout} />
        </Suspense>
      )}

    </div>
  )
}

function Root() {
  const [routeKey, setRouteKey] = useState(() => window.location.hash)
  const { shownLang } = useTranslation()

  // Keep <html lang> in sync with the UI language (screen readers, hyphenation,
  // and the browser's "translate this page?" prompt rely on it). Languages load
  // lazily, so this follows the language actually on screen and flips once the
  // chunk has arrived.
  useEffect(() => {
    document.documentElement.lang = shownLang
  }, [shownLang])

  useEffect(() => {
    const handler = () => setRouteKey(window.location.hash)
    window.addEventListener('hashchange', handler)
    return () => window.removeEventListener('hashchange', handler)
  }, [])

  if (routeKey.startsWith('#admin')) return <Suspense fallback={null}><AdminPage /></Suspense>
  return <PinLockProvider><PersonColorsProvider><App /></PersonColorsProvider></PinLockProvider>
}

export default Root
