import { pluralForm as pluralFormOf } from '../utils/plural'
import { appBadgeEnabled, appBadgeSupported, setAppBadgeEnabled } from '../utils/appBadge'
import { useState, useEffect, useRef, useMemo } from 'react'
import {
  X, Palette, Droplet, Image as ImageIcon, Bell, Shield, Database, User, Wallet, Monitor,
  CalendarClock, Users, PiggyBank, KeyRound, Hash, ChevronRight, Check, Sun, Moon, SunMoon,
  AlertTriangle, Trash2, RotateCcw, UserX, Ban, ArrowLeft,
  ShieldCheck,
} from 'lucide-react'
import { CsvImportModal } from '../components/CsvImportModal'
import { BackupModal } from '../components/BackupModal'
import { GlassCard } from '../components/GlassCard'
import { getNotificationsEnabled, setNotificationsEnabled } from '../hooks/useFixedExpenseNotifications'
import { useModalA11y } from '../hooks/useModalA11y'
import { updateWeeklyEmail, updateUserSettings } from '../api/auth'
import { DeleteAccountModal } from '../components/DeleteAccountModal'
import { deleteAllTransactions } from '../lib/deleteAllTransactions'
import { createHousehold, joinHousehold, toggleHousehold } from '../api/households'
import {
  resolveTheme, applyAccentColor, applyBackgroundColor, bgColorStorageKey, defaultBgColor,
  DEFAULT_ACCENT_COLOR, type ResolvedTheme,
} from '../utils/theme'
import { useSettingsContext } from '../context/SettingsContext'
import { LanguageSwitcher } from '../components/LanguageSwitcher'
import { SettingsDropdown } from '../components/SettingsDropdown'
import { useTranslation } from '../i18n'
import { formatDateLocale } from '../utils/format'
import { useAuth } from '../context/AuthContext'
import { usePinLockContext } from '../context/PinLockContext'
import { PinSetupModal } from '../components/PinSetupModal'
import { PinKeypad } from '../components/PinKeypad'
import { ExportDataModal } from '../components/ExportDataModal'
import type { ExportFormat, ExportPeriod } from '../components/ExportDataModal'
import { apiErrorMessage } from '../utils/apiError'
import { showErrorToast } from '../lib/toastStore'
import { SectionCard, SectionHeader, SettingRow, ChevronRow, Toggle } from './settings/ui'
import { currencyOptions, DATE_FORMATS, ACCENT_COLORS, BACKGROUND_COLORS_DARK, BACKGROUND_COLORS_LIGHT } from './settings/constants'
import { ChangePasswordModal } from './settings/ChangePasswordModal'
import { DevicesModal } from './settings/DevicesModal'
import { useDevicesAndSessions } from './settings/useDevicesAndSessions'
import { exportCsv, exportPdf, exportXlsx, periodToIsoRange } from '../lib/transactionsExport'

// ── Helpers ───────────────────────────────────────────────────────────────────

function loadLocalPref<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function saveLocalPref(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* ignore */ }
}

type DangerAction = 'transactions' | 'reset'

type SettingsSection = 'appearance' | 'finance' | 'notifications' | 'security' | 'data'

const SECTIONS = [
  { id: 'appearance' as SettingsSection, label: 'Vzhľad', icon: Palette },
  { id: 'finance' as SettingsSection, label: 'Financie', icon: Wallet },
  { id: 'notifications' as SettingsSection, label: 'Notifikácie', icon: Bell },
  { id: 'security' as SettingsSection, label: 'Bezpečnosť', icon: Shield },
  { id: 'data' as SettingsSection, label: 'Dáta', icon: Database },
] as const

// ── Main component ────────────────────────────────────────────────────────────

export function SettingsPage() {
  const { settings, updateSettings } = useSettingsContext()
  const { t, locale } = useTranslation()
  const CURRENCIES = useMemo(() => currencyOptions(locale), [locale])
  const pluralForm = (n: number, one: string, few: string, many: string) => pluralFormOf(n, { one, few, many }, locale)
  const { user, updateMonthlyEmail, refreshUser } = useAuth()
  const [defaultPage, setDefaultPage] = useState<string>(user?.defaultPage ?? 'dashboard')
  const handleDefaultPageChange = async (value: string) => {
    const before = defaultPage
    setDefaultPage(value)
    try { await updateUserSettings({ defaultPage: value }); await refreshUser() }
    catch (err) { setDefaultPage(before); showErrorToast(apiErrorMessage(err, t.common.saveFailed, t)) }
  }
  const { setupPin, hasPin, removePin } = usePinLockContext()

  const compactStorageKey = window.innerWidth < 768 ? 'finvu_compact_mobile' : 'finvu_compact_desktop'
  const compactDefault = window.innerWidth < 768

  const securityRef = useRef<HTMLDivElement>(null)
  const dataRef = useRef<HTMLDivElement>(null)

  const [activeSection, setActiveSection] = useState<SettingsSection>('appearance')
  // Mobile-only drill-down level: 'list' shows the category rows, 'detail'
  // shows the selected category's content. Desktop ignores this entirely
  // and always shows the sidebar + content layout.
  const [mobileLevel, setMobileLevel] = useState<'list' | 'detail'>('list')

  // Mobile drill-down participates in the browser history stack so a hardware
  // / swipe "back" from a sub-page returns to the section list instead of
  // skipping a whole level out of Settings. Drilling in pushes one same-hash
  // history entry (App.tsx routes on `hashchange`, which a same-hash push does
  // not fire, so the page itself stays put); back / popstate consumes it.
  const detailPushedRef = useRef(false)

  function openMobileSection(id: SettingsSection) {
    setActiveSection(id)
    setMobileLevel('detail')
    if (!detailPushedRef.current) {
      window.history.pushState({ finvuSettingsDetail: true }, '')
      detailPushedRef.current = true
    }
  }

  function backToSectionList() {
    if (detailPushedRef.current) {
      // Pop the entry we pushed; the popstate handler resets mobileLevel.
      window.history.back()
    } else {
      setMobileLevel('list')
    }
  }

  useEffect(() => {
    function onPopState() {
      if (detailPushedRef.current) {
        detailPushedRef.current = false
        setMobileLevel('list')
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  // Apply saved appearance preferences on mount + navigate to section
  useEffect(() => {
    const savedAccent = loadLocalPref<string>('accent_color', DEFAULT_ACCENT_COLOR)
    const savedCompact = loadLocalPref<boolean>(compactStorageKey, compactDefault)
    const html = document.documentElement
    applyAccentColor(savedAccent)
    html.classList.toggle('compact', savedCompact)

    const section = localStorage.getItem('settings_open_section')
    if (section) {
      localStorage.removeItem('settings_open_section')
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot hand-off read from localStorage
      if (section === 'security') { openMobileSection('security') }
      else if (section === 'data') { openMobileSection('data') }
      else if (section === 'finance') { openMobileSection('finance') }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Section 2: Appearance ─────────────────────────────────────────────────
  // theme_preference is stored as a raw string (not JSON-encoded) since
  // App.tsx's pre-render init script and Topbar both read/write it that way.
  const [theme, setThemeState] = useState<'dark' | 'light' | 'system'>(() =>
    (localStorage.getItem('theme_preference') as 'dark' | 'light' | 'system' | null) ?? 'dark'
  )

  useEffect(() => {
    const observer = new MutationObserver(() => {
      const pref = (localStorage.getItem('theme_preference') as 'dark' | 'light' | 'system' | null) ?? 'dark'
      setThemeState(pref)
    })
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])

  const [accentColor, setAccentColorState] = useState<string>(() =>
    loadLocalPref<string>('accent_color', DEFAULT_ACCENT_COLOR)
  )
  const [compactMode, setCompactModeState] = useState<boolean>(() =>
    loadLocalPref<boolean>(compactStorageKey, compactDefault)
  )

  // Resolved (dark/light) appearance the background picker should show —
  // 'system' has no swatches of its own, it just mirrors whichever the OS
  // currently resolves to.
  const resolvedTheme: ResolvedTheme = resolveTheme(theme)
  const [backgroundColor, setBackgroundColorState] = useState<string>(() =>
    loadLocalPref<string>(bgColorStorageKey(resolvedTheme), defaultBgColor(resolvedTheme))
  )

  // Keep the displayed swatch selection in sync when the resolved theme
  // changes (e.g. user flips Dark/Light, or OS theme changes under 'system').
  const [bgColorTheme, setBgColorTheme] = useState(resolvedTheme)
  if (resolvedTheme !== bgColorTheme) {
    setBgColorTheme(resolvedTheme)
    setBackgroundColorState(loadLocalPref<string>(bgColorStorageKey(resolvedTheme), defaultBgColor(resolvedTheme)))
  }

  function handleThemeChange(next: 'dark' | 'light' | 'system') {
    setThemeState(next)
    localStorage.setItem('theme_preference', next)
    const html = document.documentElement
    html.setAttribute('data-theme', resolveTheme(next))
    updateUserSettings({ theme: next }).catch(() => { /* non-critical */ })
  }

  function handleAccentChange(color: string) {
    setAccentColorState(color)
    saveLocalPref('accent_color', color)
    applyAccentColor(color)
  }

  function handleBackgroundChange(color: string) {
    setBackgroundColorState(color)
    saveLocalPref(bgColorStorageKey(resolvedTheme), color)
    applyBackgroundColor(color, resolvedTheme)
  }

  function handleCompactToggle() {
    const next = !compactMode
    setCompactModeState(next)
    saveLocalPref(compactStorageKey, next)
    document.documentElement.classList.toggle('compact', next)
  }

  // ── Security section ─────────────────────────────────────────────────────
  const [pinSetupOpen, setPinSetupOpen] = useState(false)
  const [pinRemoveOpen, setPinRemoveOpen] = useState(false)
  const [pinRemoveInput, setPinRemoveInput] = useState('')
  const [pinRemoveError, setPinRemoveError] = useState<string | null>(null)
  const [pinRemoveLoading, setPinRemoveLoading] = useState(false)
  const [pinRemoveShake, setPinRemoveShake] = useState(false)

  // Auto lock
  const [changePwOpen, setChangePwOpen] = useState(false)

  const [autoLockMinutes, setAutoLockMinutes] = useState<number | null>(() => user?.auto_lock_minutes ?? null)
  const [autoLockSaving, setAutoLockSaving] = useState(false)

  async function handleAutoLockChange(val: number | null) {
    setAutoLockMinutes(val)
    setAutoLockSaving(true)
    try {
      await updateUserSettings({ autoLockMinutes: val })
      await refreshUser()
    } finally {
      setAutoLockSaving(false)
    }
  }

  const devices = useDevicesAndSessions(activeSection === 'security', hasPin)

  // Deactivate account

  async function handlePinRemoveKey(k: string) {
    if (pinRemoveLoading) return
    if (k === 'backspace') { setPinRemoveInput(p => p.slice(0, -1)); return }
    if (pinRemoveInput.length >= 4) return
    const next = pinRemoveInput + k
    setPinRemoveInput(next)
    if (next.length === 4) {
      setPinRemoveLoading(true)
      // removePin() itself verifies currentPin server-side (direct bcrypt
      // compare, independent of the pinDevice cookie) — pre-checking via
      // verifyLockPin (pinLogin) here was wrong: pinLogin also requires a
      // valid device-binding cookie, so it spuriously rejected a correct PIN
      // on any browser that never completed PIN setup.
      try {
        await removePin(undefined, next)
        setPinRemoveOpen(false)
        setPinRemoveInput('')
        setPinRemoveError(null)
        setPinRemoveLoading(false)
      } catch {
        setPinRemoveShake(true)
        setPinRemoveError(t.profile.incorrectPin)
        setTimeout(() => { setPinRemoveShake(false); setPinRemoveInput(''); setPinRemoveLoading(false) }, 600)
      }
    }
  }

  // ── Section 3: Notifications ──────────────────────────────────────────────
  const [notificationsEnabled, setNotificationsEnabledState] = useState(getNotificationsEnabled)
  const [weeklyEmail, setWeeklyEmail] = useState(user?.weeklyEmailEnabled ?? false)
  const [weeklyEmailSaving, setWeeklyEmailSaving] = useState(false)
  const [monthlyEmail, setMonthlyEmail] = useState(user?.monthlyEmailEnabled ?? false)
  const [monthlyEmailSaving, setMonthlyEmailSaving] = useState(false)
  const [monthlyScope, setMonthlyScope] = useState<'personal' | 'family'>(user?.monthlyEmailScope ?? 'personal')
  const [monthlyHour, setMonthlyHour] = useState(user?.monthlyEmailHour ?? 9)
  const [budgetWarnings, setBudgetWarningsState] = useState(() => loadLocalPref<boolean>('budget_warnings_enabled', true))
  const [savingsGoalReminder, setSavingsGoalReminderState] = useState(() => loadLocalPref<boolean>('savings_goal_reminder_enabled', false))
  const [appBadge, setAppBadgeState] = useState(appBadgeEnabled)

  // Data section
  const [csvImportOpen, setCsvImportOpen] = useState(false)
  const [backupModal, setBackupModal] = useState<'download' | 'restore' | null>(null)

  // Deactivation modals
  const [deactivateOpen, setDeactivateOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  function handleNotificationsToggle() {
    const next = !notificationsEnabled
    setNotificationsEnabledState(next)
    setNotificationsEnabled(next)
    if (next && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission()
    }
  }

  async function handleWeeklyEmailToggle() {
    setWeeklyEmailSaving(true)
    const next = !weeklyEmail
    try {
      await updateWeeklyEmail(next)
      setWeeklyEmail(next)
    } finally {
      setWeeklyEmailSaving(false)
    }
  }

  async function handleMonthlyEmailToggle() {
    setMonthlyEmailSaving(true)
    const next = !monthlyEmail
    try {
      await updateMonthlyEmail(next)
      setMonthlyEmail(next)
    } finally {
      setMonthlyEmailSaving(false)
    }
  }

  async function saveMonthlyPref(changes: { monthlyEmailScope?: 'personal' | 'family'; monthlyEmailHour?: number }) {
    const prevScope = monthlyScope
    const prevHour = monthlyHour
    if (changes.monthlyEmailScope) setMonthlyScope(changes.monthlyEmailScope)
    if (changes.monthlyEmailHour !== undefined) setMonthlyHour(changes.monthlyEmailHour)
    try {
      await updateUserSettings(changes)
    } catch {
      setMonthlyScope(prevScope)
      setMonthlyHour(prevHour)
    }
  }

  // ── Section 4: Export ─────────────────────────────────────────────────────
  const [exportError, setExportError] = useState<string | null>(null)
  const [exportModalOpen, setExportModalOpen] = useState(false)
  const [exportGenerating, setExportGenerating] = useState(false)

  async function handleGenerateExport(format: ExportFormat, period: ExportPeriod) {
    const { fromISO, toISO } = periodToIsoRange(period)
    setExportGenerating(true)
    setExportError(null)
    try {
      if (format === 'CSV') await exportCsv(fromISO, toISO)
      else if (format === 'XLSX') await exportXlsx(fromISO, toISO)
      else await exportPdf(fromISO, toISO, period, { t, locale, currency: settings.currency || 'EUR' })
      setExportModalOpen(false)
    } catch {
      setExportError(t.settings.exportFailed)
    } finally {
      setExportGenerating(false)
    }
  }


  // ── Section 5: Danger Zone ────────────────────────────────────────────────
  const [dangerAction, setDangerAction] = useState<DangerAction | null>(null)
  const [dangerConfirmText, setDangerConfirmText] = useState('')
  const [dangerLoading, setDangerLoading] = useState(false)
  const [dangerError, setDangerError] = useState<string | null>(null)

  async function executeDangerAction() {
    if (!dangerAction) return
    setDangerLoading(true)
    setDangerError(null)
    try {
      const { failed } = await deleteAllTransactions()
      if (failed > 0) {
        setDangerError(t.settings.dangerDeletePartial.replace('{n}', String(failed)))
        return
      }
      if (dangerAction === 'reset') {
        try { localStorage.removeItem('app_settings') } catch { /* ignore */ }
      }
      setDangerAction(null)
      setDangerConfirmText('')
    } catch { setDangerError(t.settings.dangerDeleteFailed) }
    finally { setDangerLoading(false) }
  }

  // ── Delete account ────────────────────────────────────────────────────────
  // ── Savings toggle ────────────────────────────────────────────────────────
  const savingsEnabled = user?.savings_enabled ?? false
  const [savingsToggling, setSavingsToggling] = useState(false)

  async function handleSavingsToggle() {
    setSavingsToggling(true)
    try {
      await updateUserSettings({ savingsEnabled: !savingsEnabled })
      await refreshUser()
    } finally {
      setSavingsToggling(false)
    }
  }

  // ── Household ─────────────────────────────────────────────────────────────
  const householdEnabled = user?.household_enabled ?? false
  const householdId = user?.household_id ?? null
  const [householdToggling, setHouseholdToggling] = useState(false)
  const [createName, setCreateName] = useState('')
  const [createLoading, setCreateLoading] = useState(false)
  const [joinCode, setJoinCode] = useState('')
  const [joinLoading, setJoinLoading] = useState(false)
  const [joinError, setJoinError] = useState<string | null>(null)

  async function handleHouseholdToggle() {
    setHouseholdToggling(true)
    try {
      await toggleHousehold(!householdEnabled)
      await refreshUser()
      if (householdEnabled) {
        localStorage.removeItem('finvu_dashboard_view')
      }
    } finally {
      setHouseholdToggling(false)
    }
  }

  async function handleCreateHousehold() {
    if (!createName.trim()) return
    setCreateLoading(true)
    try {
      await createHousehold(createName.trim())
      await refreshUser()
      setCreateName('')
    } finally {
      setCreateLoading(false)
    }
  }

  async function handleJoinHousehold() {
    if (!joinCode.trim()) return
    setJoinLoading(true)
    setJoinError(null)
    try {
      await joinHousehold(joinCode.trim().toUpperCase())
      await refreshUser()
      setJoinCode('')
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status === 404) setJoinError(t.settings.householdJoinErrorNotFound)
      else if (status === 409) setJoinError(t.settings.householdJoinErrorMember)
      else setJoinError(t.settings.householdJoinErrorFailed)
    } finally {
      setJoinLoading(false)
    }
  }


  // ── Tracking start date ───────────────────────────────────────────────────
  const [trackingDate, setTrackingDate] = useState(() => user?.tracking_start_date ?? '')
  const [trackingSaving, setTrackingSaving] = useState(false)
  const [trackingOk, setTrackingOk] = useState(false)
  const [trackingModalOpen, setTrackingModalOpen] = useState(false)
  const [devicesModalOpen, setDevicesModalOpen] = useState(false)
  const [deactivationModalOpen, setDeactivationModalOpen] = useState(false)

  // Inline modals: shared focus/Esc/inert/scroll-lock behaviour (Esc is off while busy).
  const { dialogProps: pinRemoveModalDialogProps, panelRef: pinRemoveModalPanelRef } = useModalA11y({ open: pinRemoveOpen, onClose: pinRemoveLoading ? undefined : () => setPinRemoveOpen(false) })
  // A new danger action starts without the previous one's error (set during render)
  const [errorFor, setErrorFor] = useState(dangerAction)
  if (dangerAction !== errorFor) { setErrorFor(dangerAction); setDangerError(null) }
  const { dialogProps: dangerModalDialogProps, panelRef: dangerModalPanelRef } = useModalA11y({ open: !!dangerAction, onClose: dangerLoading ? undefined : () => setDangerAction(null) })
  const { dialogProps: deactivationModalDialogProps, panelRef: deactivationModalPanelRef } = useModalA11y({ open: deactivationModalOpen, onClose: () => setDeactivationModalOpen(false) })
  const { dialogProps: trackingModalDialogProps, panelRef: trackingModalPanelRef } = useModalA11y({ open: trackingModalOpen, onClose: trackingSaving ? undefined : () => setTrackingModalOpen(false) })

  async function handleSaveTrackingDate() {
    setTrackingSaving(true)
    setTrackingOk(false)
    try {
      await updateUserSettings({ trackingStartDate: trackingDate || null })
      await refreshUser()
      setTrackingOk(true)
      setTimeout(() => setTrackingOk(false), 2500)
    } catch { /* non-critical */ }
    finally { setTrackingSaving(false) }
  }

  async function handleClearTrackingDate() {
    setTrackingSaving(true)
    try {
      await updateUserSettings({ trackingStartDate: null })
      await refreshUser()
      setTrackingDate('')
    } catch { /* non-critical */ }
    finally { setTrackingSaving(false) }
  }

  const sectionLabels: Record<SettingsSection, string> = {
    appearance: t.settings.sectionAppearance,
    finance: t.settings.sectionFinance,
    notifications: t.settings.sectionNotifications,
    security: t.settings.sectionSecurity,
    data: t.settings.sectionData,
  }

  // Secondary text on the mobile level-1 list, so the current state shows without opening a section
  const sectionStatus: Partial<Record<SettingsSection, string>> = {
    appearance: theme === 'light' ? t.settings.themeLight : theme === 'system' ? t.settings.themeSystem : t.settings.themeDark,
    finance: settings.currency || 'EUR',
    notifications: notificationsEnabled ? t.settings.statusOn : t.settings.statusOff,
    security: t.settings.securityStatus.replace('{state}', hasPin ? t.settings.statusOn : t.settings.statusOff),
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="w-full" style={{ paddingBottom: 'var(--page-pad-bottom-nofab)' }}>

      {/* Settings page header — desktop: always the plain title.
          Mobile: plain title on the level-1 list, back-arrow + category
          name once drilled into a level-2 sub-page. */}
      <h1 className="hidden lg:block" style={{ fontFamily: "'Outfit', sans-serif", fontSize: 22, fontWeight: 700, color: 'var(--aurora-hi)', letterSpacing: '-0.3px', margin: '0 0 16px' }}>{t.settings.title}</h1>

      <div className="lg:hidden">
        {mobileLevel === 'list' ? (
          <h1 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 22, fontWeight: 700, color: 'var(--aurora-hi)', letterSpacing: '-0.3px', margin: '0 0 16px' }}>{t.settings.title}</h1>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '0 0 16px' }}>
            <button
              onClick={backToSectionList}
              aria-label={t.common.back}
              style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--aurora-glass)', border: '1px solid transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--aurora-hi)', cursor: 'pointer', flexShrink: 0 }}
            >
              <ArrowLeft size={16} />
            </button>
            <h1 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 20, fontWeight: 700, color: 'var(--aurora-hi)', letterSpacing: '-0.3px', margin: 0 }}>{sectionLabels[activeSection]}</h1>
          </div>
        )}
      </div>

      <div className="settings-grid">

        {/* Desktop-only: vertical tab list, left rail */}
        <div className="hidden lg:block" style={{ position: 'sticky', top: 0 }}>
          <GlassCard radius={18} style={{ padding: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
            {SECTIONS.map(s => {
              const Icon = s.icon
              const isActive = activeSection === s.id
              return (
                <button
                  key={s.id}
                  onClick={() => setActiveSection(s.id)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 8, width: '100%',
                    padding: '10px 14px', borderRadius: 12,
                    background: isActive ? 'linear-gradient(135deg,var(--aurora-violet),var(--aurora-fuchsia))' : 'transparent',
                    border: '1px solid transparent',
                    color: isActive ? '#fff' : 'var(--aurora-lo)',
                    fontFamily: "'Manrope', sans-serif",
                    fontSize: 13, fontWeight: 600, textAlign: 'left',
                    cursor: 'pointer', transition: 'all 0.15s',
                  }}
                >
                  <Icon size={14} strokeWidth={2} />
                  {sectionLabels[s.id]}
                </button>
              )
            })}
          </GlassCard>
        </div>

        <div style={{ minWidth: 0 }}>

          {/* Mobile-only: level-1 grouped category list — hidden once drilled into a sub-page */}
          {mobileLevel === 'list' && (
            <div className="flex lg:hidden" style={{ flexDirection: 'column', gap: 16, marginBottom: 16 }}>
              <SectionCard>
                <div className="divide-y divide-white/[0.04]">
                  {SECTIONS.map(s => (
                    <ChevronRow
                      key={s.id}
                      icon={s.icon}
                      iconColor="var(--aurora-violet)"
                      iconBg="color-mix(in srgb, var(--aurora-violet) 12%, transparent)"
                      label={sectionLabels[s.id]}
                      sublabel={sectionStatus[s.id]}
                      onClick={() => openMobileSection(s.id)}
                    />
                  ))}
                </div>
              </SectionCard>
            </div>
          )}

          {/* Content — desktop: always visible. Mobile: only once drilled into a level-2 sub-page. */}
          <div className={`settings-content ${mobileLevel === 'list' ? 'hidden lg:flex lg:flex-col' : 'flex flex-col'}`} style={{ gap: 16 }}>

          {/* ── APPEARANCE SECTION ── */}
          {activeSection === 'appearance' && (
            <>
              {/* Card 1: Téma */}
              <SectionCard>
                <SectionHeader icon={SunMoon} label={t.settings.theme} />
                <div className="divide-y divide-white/[0.04] lg:grid lg:grid-cols-2 lg:gap-x-6 lg:divide-y-0">
                  <SettingRow label={t.settings.theme} sublabel={t.settings.themeSubtitle}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {([
                        { id: 'dark', icon: Moon, label: t.settings.themeDark },
                        { id: 'light', icon: Sun, label: t.settings.themeLight },
                        { id: 'system', icon: SunMoon, label: t.settings.themeSystem },
                      ] as const).map(({ id, icon: Icon, label }) => (
                        <button
                          key={id}
                          onClick={() => handleThemeChange(id)}
                          style={{
                            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
                            padding: '8px 12px', borderRadius: 12, cursor: 'pointer',
                            border: theme === id ? '2px solid var(--aurora-violet)' : '1px solid transparent',
                            background: theme === id ? 'color-mix(in srgb, var(--aurora-violet) 12%, transparent)' : 'var(--aurora-glass)',
                            color: theme === id ? 'var(--aurora-violet-text)' : 'var(--aurora-lo)',
                            minWidth: 56, transition: 'all 0.15s', fontFamily: "'Manrope', sans-serif",
                          }}
                        >
                          <Icon size={16} />
                          <span style={{ fontSize: 12, fontWeight: theme === id ? 600 : 400 }}>{label}</span>
                        </button>
                      ))}
                    </div>
                  </SettingRow>
                  <SettingRow label={t.settings.compactMode} sublabel={t.settings.compactModeSubtitle}>
                    <Toggle checked={compactMode} onChange={handleCompactToggle} />
                  </SettingRow>
                  {/* U13: an app setting, moved here from Profil; saved as soon as it is picked */}
                  <SettingRow label={t.profile.defaultPage} sublabel={t.settings.defaultPageSubtitle}>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <select
                        value={defaultPage}
                        onChange={e => void handleDefaultPageChange(e.target.value)}
                        style={{ appearance: 'none' as const, background: 'transparent', border: 'none', outline: 'none', color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, cursor: 'pointer', paddingRight: 18, colorScheme: 'var(--aurora-color-scheme)', accentColor: 'var(--accent-color)' }}
                      >
                        {([
                          ['dashboard', t.nav.overview],
                          ['income', t.nav.income],
                          ['variable-expenses', t.expenses.variable.title],
                          ['fixed-expenses', t.expenses.fixed.title],
                          ['categories', t.nav.categories],
                          ['savings', t.nav.savings],
                        ] as const).map(([value, label]) => (
                          <option key={value} value={value} style={{ background: 'var(--aurora-panel)', color: 'var(--aurora-hi)' }}>{label}</option>
                        ))}
                      </select>
                      <ChevronRight size={14} style={{ position: 'absolute', right: 0, color: 'var(--aurora-faint)', pointerEvents: 'none' }} />
                    </div>
                  </SettingRow>
                </div>
              </SectionCard>

              {/* Card 2: Farba tlačidiel */}
              <SectionCard>
                <SectionHeader icon={Droplet} label={t.settings.accentColor} />
                <div style={{ padding: '12px 20px 16px' }}>
                  <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', marginBottom: 14, marginTop: 0 }}>{t.settings.accentColorDescription}</p>
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    {ACCENT_COLORS.map(c => (
                      <button
                        key={c.value}
                        onClick={() => handleAccentChange(c.value)}
                        title={t.settings[c.name]}
                        aria-label={t.settings[c.name]}
                        style={{
                          width: 32, height: 32, borderRadius: '50%', cursor: 'pointer',
                          border: 'none', backgroundColor: c.value, flexShrink: 0,
                          outline: accentColor === c.value ? `3px solid ${c.value}` : 'none',
                          outlineOffset: 3, transition: 'transform 0.15s',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}
                        className="hover:scale-110"
                      >
                        {accentColor === c.value && (
                          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                            <path d="M2.5 7L5.5 10L11.5 4" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </SectionCard>

              {/* Card 3: Pozadie */}
              <SectionCard>
                <SectionHeader icon={ImageIcon} label={t.settings.backgroundColor} />
                <div style={{ padding: '12px 20px 16px' }}>
                  <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', marginBottom: 14, marginTop: 0 }}>{t.settings.backgroundColorDescription}</p>
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    {(resolvedTheme === 'light' ? BACKGROUND_COLORS_LIGHT : BACKGROUND_COLORS_DARK).map(c => (
                      <button
                        key={c.value}
                        onClick={() => handleBackgroundChange(c.value)}
                        title={c.name}
                        style={{
                          width: 36, height: 36, borderRadius: 9, cursor: 'pointer',
                          border: '1px solid var(--aurora-gline)', backgroundColor: c.value, flexShrink: 0,
                          boxShadow: backgroundColor === c.value ? '0 0 0 2px var(--aurora-panel), 0 0 0 4px var(--aurora-violet)' : 'none',
                          transition: 'transform 0.15s',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}
                        className="hover:scale-110"
                      >
                        {backgroundColor === c.value && (
                          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                            <path d="M2.5 7L5.5 10L11.5 4" stroke="var(--aurora-hi)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </SectionCard>
            </>
          )}

          {/* ── FINANCE SECTION ── */}
          {activeSection === 'finance' && (
            <>
              {/* Section 1: Všeobecné */}
              <div className="settings-general-compact">
              <SectionCard>
                <SectionHeader icon={User} label={t.settings.generalSection} />
                {/* One layout for all widths: label left, control right (the desktop
                    2x2 grid put each small control inside a big sunken box) */}
                <div className="divide-y divide-white/[0.04]">
                  <SettingRow label={t.settings.currency}>
                    <SettingsDropdown
                      value={settings.currency}
                      options={CURRENCIES}
                      onChange={v => updateSettings({ currency: v })}
                    />
                  </SettingRow>

                  <SettingRow label={t.settings.language} sublabel={t.settings.languageNote}>
                    <LanguageSwitcher
                      variant="full"
                      onLanguageChange={lang => {
                        updateUserSettings({ language: lang }).catch(() => { /* non-critical */ })
                      }}
                    />
                  </SettingRow>

                  <SettingRow label={t.settings.dateFormat}>
                    <SettingsDropdown
                      value={settings.dateFormat}
                      options={DATE_FORMATS}
                      onChange={v => updateSettings({ dateFormat: v })}
                    />
                  </SettingRow>

                  <SettingRow label={t.settings.firstDayOfWeek}>
                    <div style={{ display: 'flex', background: 'var(--aurora-glass)', borderRadius: 10, padding: 3, border: '1px solid transparent' }}>
                      {(['monday', 'sunday'] as const).map((day, i) => (
                        <button
                          key={day}
                          onClick={() => updateSettings({ firstDayOfWeek: day })}
                          style={{
                            padding: '5px 16px', borderRadius: 7, fontSize: 13,
                            fontWeight: settings.firstDayOfWeek === day ? 600 : 400,
                            background: settings.firstDayOfWeek === day ? 'linear-gradient(135deg,var(--aurora-violet),var(--aurora-fuchsia))' : 'transparent',
                            color: settings.firstDayOfWeek === day ? 'white' : 'var(--aurora-lo)',
                            border: 'none', cursor: 'pointer', fontFamily: "'Manrope', sans-serif", transition: 'all 0.15s',
                          }}
                        >
                          {i === 0 ? t.daysShort[0] : t.daysShort[6]}
                        </button>
                      ))}
                    </div>
                  </SettingRow>
                </div>

              </SectionCard>
              </div>

              {/* Section: Sledovanie od dátumu */}
              <SectionCard>
                <ChevronRow
                  icon={CalendarClock}
                  iconColor="var(--aurora-violet)"
                  iconBg="color-mix(in srgb, var(--aurora-violet) 12%, transparent)"
                  label={t.settings.trackingStartLabel}
                  sublabel={user?.tracking_start_date ? formatDateLocale(user.tracking_start_date, locale, { day: 'numeric', month: 'long', year: 'numeric' }) : t.common.notSet}
                  onClick={() => setTrackingModalOpen(true)}
                />
              </SectionCard>

              {/* Section: Rodinné financie + Sporenie — side by side on desktop */}
              <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:gap-5 lg:items-start">
              <SectionCard>
                <SectionHeader icon={Users} label={t.settings.householdTitle} />
                <div className="divide-y divide-white/[0.04]">
                  <SettingRow label={t.settings.householdTitle} sublabel={householdId ? t.settings.householdSubtitleJoined : t.settings.householdSubtitleNew}>
                    <Toggle checked={householdEnabled} onChange={householdId ? () => {} : handleHouseholdToggle} disabled={householdToggling || !!householdId} />
                  </SettingRow>
                </div>

                {householdEnabled && !householdId && (
                  <div className="p-5 flex flex-col gap-4 border-t border-white/[0.06]">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Vytvor domácnosť */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 12, padding: 16 }}>
                        <p className="text-xs font-semibold" style={{ color: 'var(--aurora-hi)', fontFamily: "'Outfit', sans-serif" }}>{t.settings.householdCreate}</p>
                        <input
                          type="text"
                          placeholder={t.settings.householdCreatePlaceholder}
                          value={createName}
                          onChange={e => setCreateName(e.target.value)}
                          style={{ background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 10, color: 'var(--aurora-hi)', padding: '12px 14px', fontSize: 14, outline: 'none', width: '100%', fontFamily: "'Manrope', sans-serif", boxSizing: 'border-box' }}
                        />
                        <button
                          onClick={handleCreateHousehold}
                          disabled={createLoading || !createName.trim()}
                          style={{ background: 'linear-gradient(135deg,var(--aurora-violet),var(--aurora-fuchsia))', color: 'white', border: 'none', borderRadius: 10, padding: 12, fontSize: 14, fontWeight: 600, cursor: 'pointer', width: '100%', fontFamily: "'Outfit', sans-serif", opacity: (createLoading || !createName.trim()) ? 0.4 : 1 }}
                        >
                          {createLoading ? t.settings.householdCreating : t.settings.householdCreateBtn}
                        </button>
                      </div>

                      {/* Pripoj sa */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 12, padding: 16 }}>
                        <p className="text-xs font-semibold" style={{ color: 'var(--aurora-hi)', fontFamily: "'Outfit', sans-serif" }}>{t.settings.householdJoin}</p>
                        <input
                          type="text"
                          placeholder={t.settings.householdJoinPlaceholder}
                          value={joinCode}
                          onChange={e => { setJoinCode(e.target.value.toUpperCase()); setJoinError(null) }}
                          style={{ background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 10, color: 'var(--aurora-hi)', padding: '12px 14px', fontSize: 14, outline: 'none', width: '100%', fontFamily: "'Manrope', sans-serif", boxSizing: 'border-box' }}
                        />
                        {joinError && <p className="text-xs text-red-400">{joinError}</p>}
                        <button
                          onClick={handleJoinHousehold}
                          disabled={joinLoading || !joinCode.trim()}
                          style={{ background: 'linear-gradient(135deg,var(--aurora-violet),var(--aurora-fuchsia))', color: 'white', border: 'none', borderRadius: 10, padding: 12, fontSize: 14, fontWeight: 600, cursor: 'pointer', width: '100%', fontFamily: "'Outfit', sans-serif", opacity: (joinLoading || !joinCode.trim()) ? 0.4 : 1 }}
                        >
                          {joinLoading ? t.settings.householdJoining : t.settings.householdJoinBtn}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </SectionCard>

              {/* Section: Sporenie */}
              <SectionCard>
                <SectionHeader icon={PiggyBank} label={t.settings.savingsTitle} />
                <div className="divide-y divide-white/[0.04]">
                  <SettingRow label={t.settings.savingsTitle} sublabel={t.settings.savingsSubtitle}>
                    <Toggle checked={savingsEnabled} onChange={handleSavingsToggle} disabled={savingsToggling} />
                  </SettingRow>
                </div>
              </SectionCard>
              </div>
            </>
          )}

          {/* ── NOTIFICATIONS SECTION ── */}
          {activeSection === 'notifications' && (
            <>
              <SectionCard>
                <SectionHeader icon={Bell} label={t.settings.notificationsSection} />
                <div className="divide-y divide-white/[0.04] lg:grid lg:grid-cols-2 lg:gap-x-6 lg:divide-y-0">
                  <SettingRow label={t.settings.fixedReminders} sublabel={t.settings.fixedRemindersSubtitle}>
                    <Toggle checked={notificationsEnabled} onChange={handleNotificationsToggle} />
                  </SettingRow>

                  <SettingRow label={t.settings.budgetWarnings} sublabel={t.settings.budgetWarningsSubtitle}>
                    <Toggle
                      checked={budgetWarnings}
                      onChange={() => {
                        const next = !budgetWarnings
                        setBudgetWarningsState(next)
                        saveLocalPref('budget_warnings_enabled', next)
                      }}
                    />
                  </SettingRow>

                  <SettingRow label={t.settings.savingsGoalReminder} sublabel={t.settings.savingsGoalReminderSubtitle}>
                    <Toggle
                      checked={savingsGoalReminder}
                      onChange={() => {
                        const next = !savingsGoalReminder
                        setSavingsGoalReminderState(next)
                        saveLocalPref('savings_goal_reminder_enabled', next)
                      }}
                    />
                  </SettingRow>

                  {/* Only where the browser can put a number on the icon */}
                  {appBadgeSupported() && (
                    <SettingRow label={t.settings.appBadgeLabel} sublabel={t.settings.appBadgeSubtitle}>
                      <Toggle checked={appBadge} onChange={() => { const next = !appBadge; setAppBadgeState(next); setAppBadgeEnabled(next) }} />
                    </SettingRow>
                  )}

                  <SettingRow label={t.settings.weeklyEmailLabel} sublabel={t.settings.weeklyEmailSubtitle}>
                    <Toggle checked={weeklyEmail} onChange={handleWeeklyEmailToggle} disabled={weeklyEmailSaving} />
                  </SettingRow>

                  <SettingRow label={t.settings.monthlyEmailLabel} sublabel={t.settings.monthlyEmailSubtitle}>
                    <Toggle checked={monthlyEmail} onChange={handleMonthlyEmailToggle} disabled={monthlyEmailSaving} />
                  </SettingRow>

                  {monthlyEmail && user?.household_enabled && (
                    <SettingRow label={t.settings.monthlyEmailScopeLabel}>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <select
                        value={monthlyScope}
                        onChange={e => void saveMonthlyPref({ monthlyEmailScope: e.target.value as 'personal' | 'family' })}
                        style={{ appearance: 'none' as const, background: 'transparent', border: 'none', outline: 'none', color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, cursor: 'pointer', paddingRight: 18, colorScheme: 'var(--aurora-color-scheme)', accentColor: 'var(--accent-color)' }}
                      >
                        <option value="personal" style={{ background: 'var(--aurora-panel)', color: 'var(--aurora-hi)' }}>{t.settings.monthlyEmailScopePersonal}</option>
                        <option value="family" style={{ background: 'var(--aurora-panel)', color: 'var(--aurora-hi)' }}>{t.settings.monthlyEmailScopeFamily}</option>
                      </select>
                      <ChevronRight size={14} style={{ position: 'absolute', right: 0, color: 'var(--aurora-faint)', pointerEvents: 'none' }} />
                    </div>
                    </SettingRow>
                  )}

                  {monthlyEmail && (
                    <SettingRow label={t.settings.monthlyEmailTimeLabel}>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <select
                        value={monthlyHour}
                        onChange={e => void saveMonthlyPref({ monthlyEmailHour: Number(e.target.value) })}
                        style={{ appearance: 'none' as const, background: 'transparent', border: 'none', outline: 'none', color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, cursor: 'pointer', paddingRight: 18, colorScheme: 'var(--aurora-color-scheme)', accentColor: 'var(--accent-color)' }}
                      >
                        {Array.from({ length: 24 }, (_, h) => (
                          <option key={h} value={h} style={{ background: 'var(--aurora-panel)', color: 'var(--aurora-hi)' }}>{String(h).padStart(2, '0')}:00</option>
                        ))}
                      </select>
                      <ChevronRight size={14} style={{ position: 'absolute', right: 0, color: 'var(--aurora-faint)', pointerEvents: 'none' }} />
                    </div>
                    </SettingRow>
                  )}
                </div>
                <div className="border-t border-white/[0.04]" style={{ padding: '10px var(--card-padding, 20px)' }}>
                  <p className="text-xs" style={{ color: 'var(--aurora-faint)', fontFamily: "'Manrope', sans-serif" }}>{t.settings.notificationsNote}</p>
                </div>
              </SectionCard>
            </>
          )}

          {/* ── SECURITY SECTION ── */}
          {activeSection === 'security' && (
            <>
              <div ref={securityRef} id="bezpecnost-section">
              <SectionCard>
                <SectionHeader icon={Shield} label={t.settings.sectionSecurity} />
                <div className="divide-y divide-white/[0.04]">

                  {/* Zmeniť heslo */}
                  <ChevronRow
                    icon={KeyRound}
                    iconColor="var(--aurora-violet)"
                    iconBg="color-mix(in srgb, var(--aurora-violet) 12%, transparent)"
                    label={t.settings.changePasswordAction}
                    sublabel={t.settings.changePasswordSub}
                    onClick={() => setChangePwOpen(true)}
                  />

                  {/* PIN */}
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <ChevronRow
                        icon={Hash}
                        iconColor={hasPin ? 'var(--aurora-emerald)' : 'var(--aurora-faint)'}
                        iconBg={hasPin ? 'rgba(52,211,153,0.12)' : 'var(--aurora-glass)'}
                        label={t.settings.pinCodeLabel}
                        sublabel={hasPin ? <span style={{ color: 'var(--aurora-emerald)', fontWeight: 600 }}>{t.settings.pinIsActive}</span> : t.settings.pinAppLock}
                        onClick={() => setPinSetupOpen(true)}
                      />
                    </div>
                  </div>

                  {/* Automatické uzamknutie */}
                  <SettingRow label={t.settings.autoLock} sublabel={t.settings.autoLockSubtitle}>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center', opacity: !hasPin ? 0.4 : 1 }}>
                      <select
                        value={autoLockMinutes ?? 'never'}
                        onChange={e => handleAutoLockChange(e.target.value === 'never' ? null : Number(e.target.value))}
                        disabled={autoLockSaving || !hasPin}
                        style={{ appearance: 'none' as const, background: 'transparent', border: 'none', outline: 'none', color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, cursor: 'pointer', paddingRight: 18, colorScheme: 'var(--aurora-color-scheme)', accentColor: 'var(--accent-color)' }}
                      >
                        <option value="never" style={{ background: 'var(--aurora-panel)', color: 'var(--aurora-hi)' }}>{t.settings.autoLockNever}</option>
                        <option value="0" style={{ background: 'var(--aurora-panel)', color: 'var(--aurora-hi)' }}>{t.settings.autoLockImmediately}</option>
                        <option value="1" style={{ background: 'var(--aurora-panel)', color: 'var(--aurora-hi)' }}>{t.settings.autoLock1min}</option>
                        <option value="5" style={{ background: 'var(--aurora-panel)', color: 'var(--aurora-hi)' }}>{t.settings.autoLock5min}</option>
                        <option value="15" style={{ background: 'var(--aurora-panel)', color: 'var(--aurora-hi)' }}>{t.settings.autoLock15min}</option>
                      </select>
                      <ChevronRight size={14} style={{ position: 'absolute', right: 0, color: 'var(--aurora-faint)', pointerEvents: 'none' }} />
                    </div>
                  </SettingRow>

                </div>
              </SectionCard>
              </div>

              {/* Zariadenia a relácie — merges Aktívne relácie + PIN rýchly prístup into one modal */}
              <SectionCard>
                <ChevronRow
                  icon={Monitor}
                  iconColor="var(--aurora-lo)"
                  iconBg="var(--aurora-glass)"
                  label={t.settings.devicesAndSessionsTitle}
                  sublabel={
                    devices.sessionsLoading || (hasPin && devices.pinDevicesLoading)
                      ? t.common.loading
                      : hasPin
                        ? `${devices.sessions.length} ${pluralForm(devices.sessions.length, t.settings.sessionOne, t.settings.sessionFew, t.settings.sessionMany)} · ${devices.pinDevices.length} ${pluralForm(devices.pinDevices.length, t.settings.deviceOne, t.settings.deviceFew, t.settings.deviceMany)}`
                        : `${devices.sessions.length} ${pluralForm(devices.sessions.length, t.settings.sessionOne, t.settings.sessionFew, t.settings.sessionMany)}`
                  }
                  onClick={() => setDevicesModalOpen(true)}
                />
              </SectionCard>

              {/* DEAKTIVÁCIA — collapsed summary row */}
              <SectionCard>
                <ChevronRow
                  icon={AlertTriangle}
                  iconColor="var(--aurora-rose)"
                  iconBg="rgba(251,113,133,0.12)"
                  label={t.settings.deactivationSection.charAt(0) + t.settings.deactivationSection.slice(1).toLowerCase()}
                  sublabel={t.settings.dangerZoneSub}
                  onClick={() => setDeactivationModalOpen(true)}
                />
              </SectionCard>
            </>
          )}

          {/* ── DATA SECTION ── */}
          {activeSection === 'data' && (
            <>
              <div ref={dataRef} id="data-section">
              <SectionCard>
                <SectionHeader icon={Database} label={t.settings.exportImportTitle} />
                <div className="divide-y divide-white/[0.04] lg:grid lg:grid-cols-2 lg:gap-x-6 lg:divide-y-0">
                  <SettingRow label={t.settings.exportModalTitle} sublabel={t.settings.exportDataSub}>
                    <button
                      onClick={() => setExportModalOpen(true)}
                      style={{ padding: '7px 14px', borderRadius: 10, fontSize: 12, fontWeight: 700, background: 'linear-gradient(135deg, var(--aurora-violet), var(--aurora-fuchsia))', border: 'none', color: '#fff', cursor: 'pointer', fontFamily: "'Outfit', sans-serif" }}
                    >
                      {t.settings.exportModalTitle}
                    </button>
                  </SettingRow>
                  <SettingRow label={t.settings.importStatement} sublabel={t.settings.importStatementSub}>
                    <button
                      onClick={() => setCsvImportOpen(true)}
                      style={{ padding: '7px 14px', borderRadius: 10, fontSize: 12, fontWeight: 700, background: 'linear-gradient(135deg, var(--aurora-violet), var(--aurora-fuchsia))', border: 'none', color: '#fff', cursor: 'pointer', fontFamily: "'Outfit', sans-serif" }}
                    >
                      {t.settings.importStatement}
                    </button>
                  </SettingRow>
                </div>
                <div style={{ borderTop: '1px solid var(--aurora-gline)', padding: '10px 20px' }}>
                  <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', margin: 0 }}>{t.settings.dataNote}</p>
                </div>
                {exportError && <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-rose)', padding: '0 20px 12px', margin: 0 }}>{exportError}</p>}
              </SectionCard>
              <SectionCard>
                <SectionHeader icon={ShieldCheck} label={t.backup.sectionTitle} />
                <div className="divide-y divide-white/[0.04] lg:grid lg:grid-cols-2 lg:gap-x-6 lg:divide-y-0">
                  <SettingRow label={t.backup.downloadTitle} sublabel={t.backup.downloadSub}>
                    <button
                      onClick={() => setBackupModal('download')}
                      style={{ padding: '7px 14px', borderRadius: 10, fontSize: 12, fontWeight: 700, background: 'linear-gradient(135deg, var(--aurora-violet), var(--aurora-fuchsia))', border: 'none', color: '#fff', cursor: 'pointer', fontFamily: "'Outfit', sans-serif" }}
                    >
                      {t.backup.downloadTitle}
                    </button>
                  </SettingRow>
                  <SettingRow label={t.backup.restoreTitle} sublabel={t.backup.restoreSub}>
                    <button
                      onClick={() => setBackupModal('restore')}
                      style={{ padding: '7px 14px', borderRadius: 10, fontSize: 12, fontWeight: 700, background: 'var(--aurora-glass)', border: '1px solid transparent', color: 'var(--aurora-hi)', cursor: 'pointer', fontFamily: "'Outfit', sans-serif" }}
                    >
                      {t.backup.restore}
                    </button>
                  </SettingRow>
                </div>
              </SectionCard>
              </div>
            </>
          )}

        </div>

        </div>

      </div>

      {/* ── PIN REMOVE MODAL ── */}
      {pinRemoveOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 fade-in">
          <div
            ref={pinRemoveModalPanelRef} {...pinRemoveModalDialogProps}
            style={{ outline: 'none', background: 'var(--aurora-panel)', border: '1px solid var(--aurora-gline)', borderRadius: 16, padding: 24, width: '100%', maxWidth: 340 }}
            className="modal-in"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 style={{ fontSize: 15, fontWeight: 600, color: 'var(--aurora-hi)', margin: 0 }}>{t.profile.removePin}</h2>
              <button type="button" className="hit-44" aria-label={t.common.close} title={t.common.close} onClick={() => setPinRemoveOpen(false)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--aurora-faint)', padding: 4, display: 'flex' }}><X size={16} /></button>
            </div>
            <p style={{ fontSize: 13, color: 'var(--aurora-faint)', marginBottom: 20 }}>{t.settings.removePinConfirm}</p>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
              <PinKeypad length={4} digits={pinRemoveInput.length} shake={pinRemoveShake} disabled={pinRemoveLoading} onKey={handlePinRemoveKey} />
              {pinRemoveError && (
                <p style={{ fontSize: 12, color: 'var(--aurora-rose)', margin: 0 }}>{pinRemoveError}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── DANGER CONFIRM MODAL ── */}
      {dangerAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 fade-in">
          <div ref={dangerModalPanelRef} {...dangerModalDialogProps} style={{ outline: 'none', background: 'var(--aurora-panel)', border: '1px solid rgba(251,113,133,0.3)', borderRadius: 16, padding: 24, width: '100%', maxWidth: 384 }} className="modal-in">
            <div className="flex items-center justify-between mb-4">
              <h2 style={{ fontSize: 15, fontWeight: 600, color: 'var(--aurora-hi)', margin: 0 }}>
                {dangerAction === 'transactions' ? t.settings.deleteAllTransactions : t.settings.dangerResetTitle}
              </h2>
              <button type="button" className="hit-44" aria-label={t.common.close} title={t.common.close} onClick={() => setDangerAction(null)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--aurora-faint)', padding: 4, display: 'flex' }}>
                <X size={16} />
              </button>
            </div>
            <p className="text-sm text-[color:var(--aurora-faint)] mb-5">
              {dangerAction === 'reset' ? t.settings.dangerResetDesc : t.settings.dangerDeleteDesc}
            </p>
            {dangerError && (
              <p role="alert" className="text-sm mb-4" style={{ color: 'var(--aurora-rose)' }}>{dangerError}</p>
            )}
            {dangerAction === 'reset' && (
              <div className="mb-4">
                <label className="text-[12px] font-semibold text-red-400 mb-2 block">
                  {t.settings.dangerResetConfirmLabel}
                </label>
                <input
                  type="text"
                  placeholder={t.settings.resetConfirmWord}
                  value={dangerConfirmText}
                  onChange={e => setDangerConfirmText(e.target.value)}
                  style={{ height: 44, width: '100%', background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 10, color: 'var(--aurora-hi)', fontSize: 14, padding: '0 14px', outline: 'none', fontFamily: "'Manrope', sans-serif", boxSizing: 'border-box' }}
                />
              </div>
            )}
            <div className="flex gap-3">
              <button
                onClick={() => setDangerAction(null)}
                className="flex-1 py-2.5 rounded-xl text-sm font-medium bg-white/5 border border-white/10 text-[color:var(--aurora-faint)] hover:bg-white/10 transition-colors cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                onClick={executeDangerAction}
                disabled={dangerLoading || (dangerAction === 'reset' && dangerConfirmText.trim().toUpperCase() !== t.settings.resetConfirmWord)}
                className="flex-1 py-2.5 rounded-xl text-sm font-medium bg-red-500/20 border border-red-500/30 text-red-400 hover:bg-red-500/30 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {dangerLoading ? t.settings.dangerDeleting : t.settings.dangerDeleteBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── DEACTIVATE ACCOUNT MODAL ── */}
      {deactivateOpen && <DeleteAccountModal mode="deactivate" onClose={() => setDeactivateOpen(false)} />}

      {/* ── DELETE ACCOUNT MODAL ── */}
      {deleteOpen && <DeleteAccountModal onClose={() => setDeleteOpen(false)} />}

      {/* ── CHANGE PASSWORD MODAL ── */}
      {changePwOpen && <ChangePasswordModal onClose={() => setChangePwOpen(false)} />}

      {/* ── ZARIADENIA A RELÁCIE MODAL ── */}
      <DevicesModal open={devicesModalOpen} onClose={() => setDevicesModalOpen(false)} hasPin={hasPin} devices={devices} />

      {/* ── DEACTIVATION MODAL ── */}
      {deactivationModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 fade-in" onClick={() => setDeactivationModalOpen(false)}>
          <div ref={deactivationModalPanelRef} {...deactivationModalDialogProps} style={{ outline: 'none', background: 'var(--aurora-panel)', border: '1px solid rgba(251,113,133,0.3)', borderRadius: 20, padding: 24, width: '100%', maxWidth: 420 }} className="modal-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 16, fontWeight: 700, color: 'var(--aurora-hi)', margin: 0 }}>{t.settings.deactivationSection.charAt(0) + t.settings.deactivationSection.slice(1).toLowerCase()}</h2>
              <button type="button" className="hit-44" aria-label={t.common.close} title={t.common.close} onClick={() => setDeactivationModalOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--aurora-faint)', padding: 4 }}><X size={16} /></button>
            </div>
            {/* Each action closes this sheet first: its dialog is rendered earlier in the
                tree with the same z-index, so it would otherwise open hidden behind it. */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <ChevronRow
                icon={Trash2} iconColor="var(--aurora-rose)" iconBg="rgba(251,113,133,0.12)"
                label={t.settings.deleteAllTransactions} sublabel={t.settings.deleteAllTransactionsSub}
                onClick={() => { setDeactivationModalOpen(false); setDangerAction('transactions'); setDangerConfirmText('') }}
              />
              <ChevronRow
                icon={RotateCcw} iconColor="var(--aurora-rose)" iconBg="rgba(251,113,133,0.12)"
                label={t.settings.resetAppLabel} sublabel={t.settings.resetAppSub}
                onClick={() => { setDeactivationModalOpen(false); setDangerAction('reset'); setDangerConfirmText('') }}
              />
              <ChevronRow
                icon={Ban} iconColor="var(--aurora-rose)" iconBg="rgba(251,113,133,0.12)"
                label={t.settings.deactivateAccount} sublabel={t.settings.deactivateSub}
                onClick={() => { setDeactivationModalOpen(false); setDeactivateOpen(true) }}
              />
              <ChevronRow
                icon={UserX} iconColor="var(--aurora-rose)" iconBg="rgba(251,113,133,0.12)"
                label={t.settings.deleteAccount} sublabel={t.settings.deleteAccountSub}
                onClick={() => { setDeactivationModalOpen(false); setDeleteOpen(true) }}
              />
            </div>
          </div>
        </div>
      )}

      {/* ── OPENING BALANCE MODAL ── */}
      {/* ── TRACKING DATE MODAL ── */}
      {trackingModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 fade-in" onClick={() => setTrackingModalOpen(false)}>
          <div ref={trackingModalPanelRef} {...trackingModalDialogProps} style={{ outline: 'none', background: 'var(--aurora-panel)', border: '1px solid var(--aurora-gline)', borderRadius: 20, padding: 24, width: '100%', maxWidth: 380 }} className="modal-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 16, fontWeight: 700, color: 'var(--aurora-hi)', margin: 0 }}>{t.settings.trackingStartLabel}</h2>
              <button type="button" className="hit-44" aria-label={t.common.close} title={t.common.close} onClick={() => setTrackingModalOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--aurora-faint)', padding: 4 }}><X size={16} /></button>
            </div>
            <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', margin: '0 0 16px', lineHeight: 1.5 }}>
              {t.settings.trackingStartDesc}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
              <label style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 700, color: 'var(--aurora-faint)' }}>
                {t.settings.trackingFromShort}
              </label>
              <input
                type="date"
                value={trackingDate}
                onChange={e => setTrackingDate(e.target.value)}
                style={{
                  background: 'var(--aurora-glass)', border: '1px solid transparent',
                  borderRadius: 10, padding: '11px 14px', fontSize: 14,
                  color: 'var(--aurora-hi)', width: '100%', outline: 'none',
                  fontFamily: "'Manrope', sans-serif", boxSizing: 'border-box', colorScheme: 'var(--aurora-color-scheme)',
                }}
              />
            </div>
            {trackingOk && (
              <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-emerald)', margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: 6 }}><Check size={13} /> {t.settings.trackingSaved}</p>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={handleSaveTrackingDate}
                disabled={trackingSaving}
                style={{ flex: 1, height: 44, borderRadius: 10, fontSize: 14, fontWeight: 600, background: 'linear-gradient(135deg,var(--aurora-violet),var(--aurora-fuchsia))', color: 'white', border: 'none', cursor: 'pointer', fontFamily: "'Outfit', sans-serif", opacity: trackingSaving ? 0.6 : 1 }}
              >
                {trackingSaving ? t.common.saving : t.common.save}
              </button>
              {user?.tracking_start_date && (
                <button
                  onClick={handleClearTrackingDate}
                  disabled={trackingSaving}
                  style={{ flex: 1, height: 44, borderRadius: 10, fontSize: 14, fontWeight: 500, background: 'var(--aurora-glass)', border: '1px solid transparent', color: 'var(--aurora-lo)', cursor: 'pointer', fontFamily: "'Manrope', sans-serif", opacity: trackingSaving ? 0.6 : 1 }}
                >
                  {t.settings.trackingClear}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── EXPORT DATA MODAL ── */}
      <ExportDataModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        onGenerate={handleGenerateExport}
        generating={exportGenerating}
      />

      {/* ── CSV IMPORT MODAL ── */}
      <CsvImportModal open={csvImportOpen} onClose={() => setCsvImportOpen(false)} />

      {/* ── BACKUP / RESTORE MODAL ── */}
      <BackupModal open={backupModal !== null} mode={backupModal ?? 'download'} onClose={() => setBackupModal(null)} />

      <PinSetupModal
        open={pinSetupOpen}
        onClose={() => setPinSetupOpen(false)}
        // Turning the PIN off lives in the PIN's own dialog (no bin beside the row)
        onRemove={hasPin ? () => { setPinSetupOpen(false); setPinRemoveOpen(true); setPinRemoveInput(''); setPinRemoveError(null) } : undefined}
        identityCheck={hasPin ? 'pin' : (user?.has_password ? 'password' : (user?.has_google ? 'google' : null))}
        onSetPin={async (pin, identity) => {
          await setupPin(pin, identity?.currentPassword, identity?.currentPin, identity?.googleAccessToken)
        }}
      />

    </div>
  )
}
