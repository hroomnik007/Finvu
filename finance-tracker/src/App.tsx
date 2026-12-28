import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { PersonColorsProvider } from './components/PersonColorsProvider'
import { modalStack } from './utils/modalA11y'
import { useQueryClient } from '@tanstack/react-query'
import { AppNav } from './components/AppNav'
import { BottomNav } from './components/BottomNav'
import { Topbar } from './components/Topbar'
import { GlobalFAB, type FabLaunch } from './components/GlobalFAB'
import { requestPageAdd } from './utils/addFormEvents'
import { ExpenseTabs } from './components/ExpenseTabs'
import { EXPENSE_MENU_PAGES } from './utils/bottomNav'
import { takePendingIntent, takeSharedFile } from './utils/shareIntent'
import { PullToRefresh } from './components/PullToRefresh'
import { ToastContainer } from './components/ToastContainer'
import { OfflineStatus } from './components/OfflineStatus'
import { LoginPage } from './pages/Login'

// Pages are lazy-loaded so the entry chunk stays small (recharts, xlsx and
// admin code load on demand); workbox precaches the chunks for offline use.
const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })))
const IncomePage = lazy(() => import('./pages/Income').then(m => ({ default: m.IncomePage })))
const VariableExpensesPage = lazy(() => import('./pages/VariableExpenses').then(m => ({ default: m.VariableExpensesPage })))
const FixedExpensesPage = lazy(() => import('./pages/FixedExpenses').then(m => ({ default: m.FixedExpensesPage })))
const CategoriesPage = lazy(() => import('./pages/Categories').then(m => ({ default: m.CategoriesPage })))
const AnnualPage = lazy(() => import('./pages/Annual').then(m => ({ default: m.AnnualPage })))
const MonthClosePage = lazy(() => import('./pages/MonthClose').then(m => ({ default: m.MonthClosePage })))
const SearchPage = lazy(() => import('./pages/Search').then(m => ({ default: m.SearchPage })))
const SettingsPage = lazy(() => import('./pages/Settings').then(m => ({ default: m.SettingsPage })))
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
import { PinLockProvider, usePinLockContext } from './context/PinLockContext'
import { useToast } from './hooks/useToast'
import { useTranslation, type Translations } from './i18n'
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
import { fetchHouseholdData, householdQueryKey } from './hooks/useHousehold'
const HouseholdPage = lazy(() => import('./pages/Household').then(m => ({ default: m.HouseholdPage })))
const SavingsPage = lazy(() => import('./pages/Savings').then(m => ({ default: m.SavingsPage })))
import { PWAUpdateBanner } from './components/PWAUpdateBanner'
import { CommandPalette } from './components/CommandPalette'
import { updateUserSettings, sessionCheck } from './api/auth'
import { trackingStartOf } from './utils/trackingStart'
import {
  resolveTheme, applyAccentColor, applyBackgroundColor, bgColorStorageKey, defaultBgColor,
  DEFAULT_ACCENT_COLOR, type ThemePreference,
} from './utils/theme'

// Initialize appearance preferences from localStorage before first render
;(() => {
  try {
    const html = document.documentElement
    const accent = JSON.parse(localStorage.getItem('accent_color') ?? 'null') as string | null
    const isMobile = window.innerWidth < 768
    const compactKey = isMobile ? 'finvu_compact_mobile' : 'finvu_compact_desktop'
    const compactDefault = isMobile ? 'true' : 'false'
    const compact = JSON.parse(localStorage.getItem(compactKey) ?? compactDefault) as boolean
    const theme = (localStorage.getItem('theme_preference') ?? 'dark') as ThemePreference
    const resolvedTheme = resolveTheme(theme)
    applyAccentColor(accent ?? DEFAULT_ACCENT_COLOR)
    const bgColor = JSON.parse(localStorage.getItem(bgColorStorageKey(resolvedTheme)) ?? 'null') as string | null
    applyBackgroundColor(bgColor ?? defaultBgColor(resolvedTheme), resolvedTheme)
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

// Pages without a visible <h1> of their own get a visually hidden one (App renders it)
const SR_ONLY_TITLE: Partial<Record<Page, (t: Translations) => string>> = {
  dashboard: t => t.nav.overview,
  income: t => t.nav.income,
  'variable-expenses': t => t.nav.variable,
  'fixed-expenses': t => t.nav.fixed,
  categories: t => t.nav.categories,
  savings: t => t.nav.savings,
  household: t => t.nav.household,
}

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
        showToast(name, { variant: 'achievement', icon: meta?.emoji, label: t.achievements.toastLabel })
      }
    })
  }, [isAuthenticated, t, showToast])

  const { locked, lockMethod, verifyPin } = usePinLockContext()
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
  const [isDesktop, setIsDesktop] = useState(() => window.innerWidth >= 1024)
  const [cmdPaletteOpen, setCmdPaletteOpen] = useState(false)
  const [fabTrigger, setFabTrigger] = useState(0)
  const [savingsFabTrigger, setSavingsFabTrigger] = useState(0)
  // Home-screen shortcut / share sheet launch, acted on once signed in.
  const [fabLaunch, setFabLaunch] = useState<FabLaunch | null>(null)
  const [sharedFile, setSharedFile] = useState<File | null>(null)
  const [postLoginReady, setPostLoginReady] = useState(0)

  // Re-apply the per-theme background tint whenever `data-theme` changes
  // (theme toggle can be flipped from Topbar, Login, Settings, ForgotPassword,
  // AuthContext, ...). `--aurora-bg` is set as an inline style so it survives
  // the stylesheet's dark/light block switching, which means it also needs to
  // be swapped by hand when the resolved theme itself switches.
  useEffect(() => {
    const html = document.documentElement
    const reapply = () => {
      const resolved = (html.getAttribute('data-theme') as 'dark' | 'light' | null) ?? 'dark'
      const saved = JSON.parse(localStorage.getItem(bgColorStorageKey(resolved)) ?? 'null') as string | null
      applyBackgroundColor(saved ?? defaultBgColor(resolved), resolved)
    }
    const observer = new MutationObserver(reapply)
    observer.observe(html, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const handler = () => setIsDesktop(window.innerWidth >= 1024)
    let resizeTimer: ReturnType<typeof setTimeout>
    const debouncedHandler = () => {
      clearTimeout(resizeTimer)
      resizeTimer = setTimeout(handler, 150)
    }
    window.addEventListener('resize', debouncedHandler)
    return () => {
      window.removeEventListener('resize', debouncedHandler)
      clearTimeout(resizeTimer)
    }
  }, [])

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
      setPage(getPageFromHash())
      if (!isAuthenticated) setAuthPage(getAuthPageFromHash())
    }
    window.addEventListener('hashchange', handler)
    return () => window.removeEventListener('hashchange', handler)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated])

  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem('sidebar_collapsed') === 'true' } catch { return false }
  })

  const toggleSidebar = () => {
    setSidebarCollapsed(prev => {
      const next = !prev
      try { localStorage.setItem('sidebar_collapsed', String(next)) } catch { /* ignore */ }
      return next
    })
  }

  const setSidebar = (collapsed: boolean) => {
    setSidebarCollapsed(collapsed)
    try { localStorage.setItem('sidebar_collapsed', String(collapsed)) } catch { /* ignore */ }
  }

  // Keyboard shortcuts (listed in the command palette): ← collapses and →
  // expands the sidebar, N new expense, P new income, / opens Hľadať (Topbar).
  // Outside text fields and open dialogs.
  const shortcutRef = useRef({ page, setSidebar })
  useEffect(() => { shortcutRef.current = { page, setSidebar } })
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        shortcutRef.current.setSidebar(e.key === 'ArrowLeft'); return
      }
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
  const [monthPick, setMonthPick] = useState<{ page: Page; month: number; year: number } | null>(null)
  const [pickPage, setPickPage] = useState<Page>(page)
  if (pickPage !== page) {
    setPickPage(page)
    if (monthPick && monthPick.page !== page) setMonthPick(null)
  }
  const pick = monthPick && monthPick.page === page ? monthPick : null
  const month = pick?.month ?? now.getMonth() + 1
  const year = pick?.year ?? now.getFullYear()
  const handleMonthChange = (m: number, y: number, onPage: Page = page) => {
    setMonthPick(m === now.getMonth() + 1 && y === now.getFullYear() ? null : { page: onPage, month: m, year: y })
  }

  const householdEnabled = user?.household_enabled ?? false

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

  return (
    <div style={{
      display: 'flex',
      height: '100svh',
      width: '100vw',
      overflow: 'hidden',
      background: 'var(--aurora-bg-image)',
    }}>
      <PWAUpdateBanner />
      {locked && lockMethod === 'pin' && (
        <PinLock
          onVerify={verifyPin}
          onFallbackToLogin={handleLogout}
        />
      )}
      <ToastContainer toasts={toasts} />

      <CommandPalette
        open={cmdPaletteOpen}
        onClose={() => setCmdPaletteOpen(false)}
        onNavigate={(p) => { setPage(p); setCmdPaletteOpen(false) }}
        onAdd={(type) => { setPage(type === 'income' ? 'income' : 'variable-expenses'); setCmdPaletteOpen(false) }}
        onToggleTheme={() => { handleToggleTheme(); setCmdPaletteOpen(false) }}
        transactions={[
          ...allVariableExpenses.map(t => ({ id: t.id ?? '', label: t.note || '—', amount: -t.amount, date: t.date, type: 'expense' as const })),
          ...allIncomes.map(i => ({ id: i.id ?? '', label: i.label, amount: i.amount, date: i.date, type: 'income' as const })),
        ]}
        onTransactionNavigate={(type) => { setPage(type === 'income' ? 'income' : 'variable-expenses'); setCmdPaletteOpen(false) }}
      />

      {/* Sidebar — desktop only */}
      {isDesktop && (
        <AppNav
          current={page}
          onChange={setPage}
          collapsed={sidebarCollapsed}
          onToggle={toggleSidebar}
          onOpenProfile={() => { setProfileOrigin(null); setIsProfileOpen(true) }}
        />
      )}

      {/* Physical gap between sidebar and main — transparent so the app
          shell's radial background glow (set on the wrapper above) shows
          through continuously across sidebar + gap + main, with no seams. */}
      {isDesktop && (
        <div style={{ width: '12px', flexShrink: 0, background: 'transparent' }} />
      )}

      {/* Main content column */}
      <main style={{
        flex: 1,
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        background: 'transparent',
      }}>
        {/* Pages that show no visible title still need one for screen readers */}
        {SR_ONLY_TITLE[page] && <h1 className="sr-only">{SR_ONLY_TITLE[page](t)}</h1>}
        <Topbar
          page={page}
          month={month}
          year={year}
          onMonthChange={handleMonthChange}
          dashView={dashView}
          onDashViewChange={handleDashViewChange}
          onOpenProfile={origin => { setProfileOrigin(origin ?? null); setIsProfileOpen(true) }}
          onOpenAdd={() => { if (page === 'savings') setSavingsFabTrigger(v => v + 1); else setFabTrigger(v => v + 1) }}
          onNavigate={setPage}
          onToggleTheme={handleToggleTheme}
        />
        <OfflineStatus />
        {!isDesktop && EXPENSE_MENU_PAGES.includes(page) && <ExpenseTabs current={page} onChange={setPage} />}
        <PullToRefresh onRefresh={() => queryClient.refetchQueries()}>
          <Suspense fallback={null}>
          {page === 'dashboard' && (
            <Dashboard
              month={month} year={year} onNavigate={setPage} dashView={dashView}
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
          {page === 'categories' && <CategoriesPage showToast={showToast} onNavigate={setPage} />}
          {/* Search always offers the household's members as a filter (no Moje / Rodinné switch here) */}
          {page === 'search' && <SearchPage scope={householdEnabled ? 'family' : 'personal'} />}
          {page === 'annual' && <AnnualPage scope={dashView} />}
          {page === 'month-close' && <MonthClosePage onNavigate={setPage} onMonthChange={handleMonthChange} />}
          {(page === 'settings' || page === 'household') && (
            <div style={{ flex: 1, overflowY: 'auto' }}>
              <div style={{ padding: `20px calc(20px + var(--page-inset, 0px))`, minHeight: '100%' }}>
                {page === 'settings' && <SettingsPage />}
                {page === 'household' && <HouseholdPage month={month} year={year} showToast={showToast} />}
              </div>
            </div>
          )}
          {page === 'savings' && <SavingsPage openAddTrigger={savingsFabTrigger} />}
          </Suspense>
        </PullToRefresh>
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
      {!isDesktop && <BottomNav current={page} onChange={setPage} onAdd={() => {
        // Pages with their own add form open it (it carries the CSV import);
        // elsewhere the shared form opens, a one-off expense by default
        if (page === 'savings') setSavingsFabTrigger(v => v + 1)
        else if (PAGE_OWN_ADD_FORM.includes(page)) requestPageAdd()
        else setFabTrigger(v => v + 1)
      }} />}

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
