import { pluralForm as pluralFormOf, pluralText } from '../utils/plural'
import { useHousehold } from '../hooks/useHousehold'
import { appBadgeEnabled, appBadgeSupported, setAppBadgeEnabled } from '../utils/appBadge'
import { useState, useEffect, useRef, useMemo } from 'react'
import {
  Bell, CalendarRange, Check, ChevronLeft, Database, Palette, ShieldCheck, SlidersHorizontal, Wallet,
} from 'lucide-react'
import { CsvImportModal } from '../components/CsvImportModal'
import { BackupModal } from '../components/BackupModal'
import { getNotificationsEnabled, setNotificationsEnabled } from '../hooks/useFixedExpenseNotifications'
import { DialogHeader } from '../components/DialogHeader'
import { CompactModal } from '../components/CompactModal'
import { DateInput } from '../components/DateInput'
import { useModalA11y } from '../hooks/useModalA11y'
import { updateWeeklyEmail, updateUserSettings } from '../api/auth'
import { DeleteAccountModal } from '../components/DeleteAccountModal'
import { deleteAllTransactions } from '../lib/deleteAllTransactions'
import { createHousehold, joinHousehold, toggleHousehold } from '../api/households'
import { resolveTheme } from '../utils/theme'
import { useSettingsContext } from '../context/SettingsContext'
import { LanguageSwitcher, languageName } from '../components/LanguageSwitcher'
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
import { SectionCard, SectionRow, SettingRow, SettingSelect, SegControl, ChevronRow, Toggle } from './settings/ui'
import { currencyOptions, dateFormatOptions } from './settings/constants'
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

type SettingsSection = 'general' | 'appearance' | 'finance' | 'notifications' | 'security' | 'data'

const SECTION_GROUPS = [
  { id: 'app', sections: [{ id: 'general', icon: SlidersHorizontal }, { id: 'appearance', icon: Palette }, { id: 'notifications', icon: Bell }] },
  { id: 'money', sections: [{ id: 'finance', icon: Wallet }, { id: 'data', icon: Database }] },
  { id: 'account', sections: [{ id: 'security', icon: ShieldCheck }] },
] as const

/** "V aplikácii — prídu, keď je Finvu otvorené": how the messages of a card arrive. */
function NotifHeader({ title, note }: { title: string; note: string }) {
  return (
    <div style={{ padding: '16px 20px 4px' }}>
      <h2 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 16, fontWeight: 600, color: 'var(--aurora-hi)', margin: 0 }}>{title}</h2>
      <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', margin: '2px 0 0' }}>{note}</p>
    </div>
  )
}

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
  const { setupPin, hasPin, removePin, pinLength } = usePinLockContext()

  const compactStorageKey = window.innerWidth < 768 ? 'finvu_compact_mobile' : 'finvu_compact_desktop'
  const compactDefault = window.innerWidth < 768


  const [activeSection, setActiveSection] = useState<SettingsSection>('general')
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
    const savedCompact = loadLocalPref<boolean>(compactStorageKey, compactDefault)
    const html = document.documentElement
    html.classList.toggle('compact', savedCompact)

    const section = localStorage.getItem('settings_open_section')
    if (section) {
      localStorage.removeItem('settings_open_section')
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot hand-off read from localStorage
      if (section === 'security' || section === 'data' || section === 'finance') openMobileSection(section)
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

  const [compactMode, setCompactModeState] = useState<boolean>(() =>
    loadLocalPref<boolean>(compactStorageKey, compactDefault)
  )

  function handleThemeChange(next: 'dark' | 'light' | 'system') {
    setThemeState(next)
    localStorage.setItem('theme_preference', next)
    const html = document.documentElement
    html.setAttribute('data-theme', resolveTheme(next))
    updateUserSettings({ theme: next }).catch(() => { /* non-critical */ })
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
    if (pinRemoveInput.length >= pinLength) return
    const next = pinRemoveInput + k
    setPinRemoveInput(next)
    if (next.length === pinLength) {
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
  const { household } = useHousehold()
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
    general: t.settings.generalSection,
    appearance: t.settings.sectionAppearance,
    finance: t.settings.sectionFinance,
    notifications: t.settings.sectionNotifications,
    security: t.settings.sectionSecurity,
    data: t.settings.sectionData,
  }

  const groupLabels = { app: t.settings.groupApp, money: t.settings.groupMoney, account: t.settings.groupAccount }

  // Second line of each section row: the current state, readable without opening the section
  const notifSwitches = [notificationsEnabled, weeklyEmail, monthlyEmail, ...(appBadgeSupported() ? [appBadge] : [])]
  const notifOn = notifSwitches.filter(Boolean).length
  const sectionStatus: Record<SettingsSection, string> = {
    general: [languageName(locale), dateFormatOptions(locale).find(o => o.value === settings.dateFormat)?.label].filter(Boolean).join(' · '),
    appearance: theme === 'light' ? t.settings.themeLight : theme === 'system' ? t.settings.themeSystem : t.settings.themeDark,
    finance: [
      CURRENCIES.find(c => c.value === settings.currency)?.label ?? 'EUR',
      ...(savingsEnabled ? [t.settings.savingsTitle] : []),
    ].join(' · '),
    notifications: notifOn === 0 ? t.settings.notifNoneOn : (notifSwitches.length === 4 ? t.settings.notifOnOf4 : t.settings.notifOnOf3).replace('{on}', String(notifOn)),
    security: hasPin ? t.settings.pinOn : t.settings.pinOff,
    data: t.settings.dataStatus,
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="w-full" style={{ paddingBottom: 'var(--page-pad-bottom-nofab)' }}>

      {/* Phone: the title, or the section's name with a way back once a section is open.
          On desktop the title is in the top bar. */}
      <div className="flex lg:hidden" style={{ alignItems: 'center', minHeight: 44, marginBottom: 10 }}>
        {mobileLevel === 'detail' && (
          <button type="button" onClick={backToSectionList} aria-label={t.common.back} className="settings-back">
            <ChevronLeft size={24} aria-hidden />
          </button>
        )}
        <h1 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 22, fontWeight: 700, color: 'var(--aurora-hi)', letterSpacing: '-0.3px', margin: 0 }}>
          {mobileLevel === 'detail' ? sectionLabels[activeSection] : t.settings.title}
        </h1>
      </div>

      <div className="settings-grid">

        {/* Section list. Phone: the first level, hidden while a section is open. Desktop: always on the left. */}
        <nav aria-label={t.settings.title} className={`settings-list ${mobileLevel === 'detail' ? 'hidden lg:flex' : 'flex'}`}>
          {SECTION_GROUPS.map(group => (
            <div key={group.id}>
              <h2 className="settings-group">{groupLabels[group.id]}</h2>
              <SectionCard>
                <div className="settings-rows">
                  {group.sections.map(({ id, icon }) => (
                    <SectionRow
                      key={id} icon={icon} label={sectionLabels[id]} status={sectionStatus[id]} current={activeSection === id}
                      onClick={() => { if (window.innerWidth >= 1024) setActiveSection(id); else openMobileSection(id) }}
                    />
                  ))}
                </div>
              </SectionCard>
            </div>
          ))}
        </nav>

        <div className={`settings-content ${mobileLevel === 'list' ? 'hidden lg:flex' : 'flex'}`} style={{ minWidth: 0, flexDirection: 'column', gap: 16 }}>
          <h2 className="settings-title hidden lg:block">{sectionLabels[activeSection]}</h2>

          {/* ── APPEARANCE SECTION ── */}
          {activeSection === 'appearance' && (
            <SectionCard>
                <div className="settings-rows">
                  <SettingRow label={t.settings.theme} sublabel={t.settings.themeSubtitle} stack>
                    <SegControl
                      value={theme}
                      options={[
                        { value: 'light', label: t.settings.themeLight },
                        { value: 'dark', label: t.settings.themeDark },
                        { value: 'system', label: t.settings.themeSystem },
                      ]}
                      onChange={handleThemeChange}
                    />
                  </SettingRow>
                  <SettingRow label={t.settings.compactMode} sublabel={t.settings.compactModeSubtitle}>
                    <Toggle checked={compactMode} onChange={handleCompactToggle} />
                  </SettingRow>
                </div>
              </SectionCard>
          )}

          {/* ── GENERAL SECTION: language, date format, start page ── */}
          {activeSection === 'general' && (
              <SectionCard>
                <div className="settings-rows">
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
                      options={dateFormatOptions(locale)}
                      onChange={v => updateSettings({ dateFormat: v })}
                    />
                  </SettingRow>

                  {/* Saved as soon as it is picked */}
                  <SettingRow label={t.profile.defaultPage} sublabel={t.settings.defaultPageSubtitle}>
                    <SettingSelect
                        value={defaultPage}
                        onChange={e => void handleDefaultPageChange(e.target.value)}
                    >
                        {([
                          ['dashboard', t.nav.overview],
                          ['income', t.nav.income],
                          ['variable-expenses', t.expenses.variable.title],
                          ['fixed-expenses', t.expenses.fixed.title],
                          ['categories', t.nav.categories],
                          ['savings', t.nav.savings],
                        ] as const).map(([value, label]) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                    </SettingSelect>
                  </SettingRow>
                </div>
              </SectionCard>
          )}

          {/* ── FINANCE SECTION ── */}
          {activeSection === 'finance' && (
              <SectionCard>
                <div className="settings-rows">
                  <SettingRow label={t.settings.currency}>
                    <SettingsDropdown
                      value={settings.currency}
                      options={CURRENCIES}
                      onChange={v => updateSettings({ currency: v })}
                    />
                  </SettingRow>

                  <SettingRow label={t.settings.firstDayOfWeek}>
                    <SegControl
                      value={settings.firstDayOfWeek === 'sunday' ? 'sunday' : 'monday'}
                      options={[{ value: 'monday', label: t.daysShort[0] }, { value: 'sunday', label: t.daysShort[6] }]}
                      onChange={day => updateSettings({ firstDayOfWeek: day })}
                    />
                  </SettingRow>
                  <ChevronRow
                    label={t.settings.trackingStartLabel}
                    sublabel={user?.tracking_start_date ? formatDateLocale(user.tracking_start_date, locale, { day: 'numeric', month: 'long', year: 'numeric' }) : t.common.notSet}
                    onClick={() => setTrackingModalOpen(true)}
                  />
                  <SettingRow label={t.settings.householdTitle} sublabel={!householdId ? t.settings.householdSubtitleNew : household ? t.settings.householdSubtitleJoined.replace('{name}', household.name).replace('{members}', pluralText(household.members.length, t.settings.householdMembers, locale)) : undefined}>
                    <Toggle checked={householdEnabled} onChange={householdId ? () => {} : handleHouseholdToggle} disabled={householdToggling || !!householdId} />
                  </SettingRow>

                {householdEnabled && !householdId && (
                  <div className="p-5 flex flex-col gap-4">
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
                          style={{ background: 'var(--aurora-fill)', color: 'var(--aurora-on-fill)', border: 'none', borderRadius: 99, padding: 12, fontSize: 14, fontWeight: 700, cursor: 'pointer', width: '100%', fontFamily: "'Manrope', sans-serif", opacity: (createLoading || !createName.trim()) ? 0.4 : 1 }}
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
                          style={{ background: 'var(--aurora-fill)', color: 'var(--aurora-on-fill)', border: 'none', borderRadius: 99, padding: 12, fontSize: 14, fontWeight: 700, cursor: 'pointer', width: '100%', fontFamily: "'Manrope', sans-serif", opacity: (joinLoading || !joinCode.trim()) ? 0.4 : 1 }}
                        >
                          {joinLoading ? t.settings.householdJoining : t.settings.householdJoinBtn}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
                  <SettingRow label={t.settings.savingsTitle} sublabel={t.settings.savingsSubtitle}>
                    <Toggle checked={savingsEnabled} onChange={handleSavingsToggle} disabled={savingsToggling} />
                  </SettingRow>
                </div>
              </SectionCard>
          )}

          {/* ── NOTIFICATIONS SECTION ── */}
          {activeSection === 'notifications' && (
            <>
              <SectionCard>
                <NotifHeader title={t.settings.notifInApp} note={t.settings.notifInAppNote} />
                <div className="settings-rows">
                  <SettingRow label={t.settings.fixedReminders} sublabel={t.settings.fixedRemindersSubtitle}>
                    <Toggle checked={notificationsEnabled} onChange={handleNotificationsToggle} />
                  </SettingRow>

                  {/* Only where the browser can put a number on the icon */}
                  {appBadgeSupported() && (
                    <SettingRow label={t.settings.appBadgeLabel} sublabel={t.settings.appBadgeSubtitle}>
                      <Toggle checked={appBadge} onChange={() => { const next = !appBadge; setAppBadgeState(next); setAppBadgeEnabled(next) }} />
                    </SettingRow>
                  )}

                </div>
              </SectionCard>
              <SectionCard>
                <NotifHeader title={t.settings.notifEmail} note={t.settings.notifEmailNote} />
                <div className="settings-rows">
                  <SettingRow label={t.settings.weeklyEmailLabel} sublabel={t.settings.weeklyEmailSubtitle}>
                    <Toggle checked={weeklyEmail} onChange={handleWeeklyEmailToggle} disabled={weeklyEmailSaving} />
                  </SettingRow>

                  <SettingRow label={t.settings.monthlyEmailLabel} sublabel={t.settings.monthlyEmailSubtitle.replace('{hour}', `${monthlyHour}:00`)}>
                    <Toggle checked={monthlyEmail} onChange={handleMonthlyEmailToggle} disabled={monthlyEmailSaving} />
                  </SettingRow>

                  {monthlyEmail && user?.household_enabled && (
                    <SettingRow label={t.settings.monthlyEmailScopeLabel}>
                    <SettingSelect
                        value={monthlyScope}
                        onChange={e => void saveMonthlyPref({ monthlyEmailScope: e.target.value as 'personal' | 'family' })}
                    >
                        <option value="personal">{t.settings.monthlyEmailScopePersonal}</option>
                        <option value="family">{t.settings.monthlyEmailScopeFamily}</option>
                    </SettingSelect>
                    </SettingRow>
                  )}

                  {monthlyEmail && (
                    <SettingRow label={t.settings.monthlyEmailTimeLabel}>
                    <SettingSelect
                        value={monthlyHour}
                        onChange={e => void saveMonthlyPref({ monthlyEmailHour: Number(e.target.value) })}
                    >
                        {Array.from({ length: 24 }, (_, h) => (
                          <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>
                        ))}
                    </SettingSelect>
                    </SettingRow>
                  )}
                </div>
              </SectionCard>
            </>
          )}

          {/* ── SECURITY SECTION ── */}
          {activeSection === 'security' && (
            <SectionCard>
              <div className="settings-rows">
                  <ChevronRow
                    label={t.settings.pinCodeLabel}
                    sublabel={hasPin ? t.settings.pinIsActive : t.settings.pinAppLock}
                    onClick={() => setPinSetupOpen(true)}
                  />

                  {/* Automatické uzamknutie */}
                  <SettingRow label={t.settings.autoLock} sublabel={t.settings.autoLockSubtitle}>
                    <SettingSelect
                        value={autoLockMinutes ?? 'never'}
                        onChange={e => handleAutoLockChange(e.target.value === 'never' ? null : Number(e.target.value))}
                        disabled={autoLockSaving || !hasPin}
                    >
                        <option value="never">{t.settings.autoLockNever}</option>
                        <option value="0">{t.settings.autoLockImmediately}</option>
                        <option value="1">{t.settings.autoLock1min}</option>
                        <option value="5">{t.settings.autoLock5min}</option>
                        <option value="15">{t.settings.autoLock15min}</option>
                    </SettingSelect>
                  </SettingRow>

                  <ChevronRow label={t.settings.changePasswordAction} onClick={() => setChangePwOpen(true)} />

                <ChevronRow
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

                <ChevronRow danger label={t.settings.deactivationSection} onClick={() => setDeactivationModalOpen(true)} />
              </div>
            </SectionCard>
          )}

          {/* ── DATA SECTION ── */}
          {activeSection === 'data' && (
            <SectionCard>
              <div className="settings-rows">
                <ChevronRow label={t.settings.exportWhat} sublabel={t.settings.exportDataSub} onClick={() => setExportModalOpen(true)} />
                <ChevronRow label={t.settings.importStatement} sublabel={t.settings.importStatementSub} onClick={() => setCsvImportOpen(true)} />
                <ChevronRow label={t.backup.download} sublabel={t.backup.downloadSub} onClick={() => setBackupModal('download')} />
                <ChevronRow label={t.backup.restoreTitle} sublabel={t.backup.restoreSub} onClick={() => setBackupModal('restore')} />
                <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', margin: 0, padding: '12px 20px' }}>{t.settings.dataNote}</p>
              </div>
              {exportError && <p role="alert" style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-rose)', padding: '0 20px 12px', margin: 0 }}>{exportError}</p>}
            </SectionCard>
          )}

        </div>

      </div>

      {/* ── PIN REMOVE MODAL ── */}
      {pinRemoveOpen && (
        <div className="dlg-overlay fade-in">
          <div ref={pinRemoveModalPanelRef} {...pinRemoveModalDialogProps} className="dlg dlg-in" style={{ maxWidth: 340 }}>
            <DialogHeader title={t.profile.removePin} onClose={() => setPinRemoveOpen(false)} closeDisabled={pinRemoveLoading} />
            <p style={{ fontSize: 13, color: 'var(--aurora-faint)', marginBottom: 20 }}>{t.settings.removePinConfirm}</p>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
              <PinKeypad length={pinLength} digits={pinRemoveInput.length} shake={pinRemoveShake} disabled={pinRemoveLoading} onKey={handlePinRemoveKey} />
              {pinRemoveError && (
                <p style={{ fontSize: 13, color: 'var(--aurora-rose)', margin: 0 }}>{pinRemoveError}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── DANGER CONFIRM MODAL ── */}
      {dangerAction && (
        <div className="dlg-overlay fade-in">
          <div ref={dangerModalPanelRef} {...dangerModalDialogProps} className="dlg dlg-in" style={{ maxWidth: 384 }}>
            <DialogHeader
              title={dangerAction === 'transactions' ? t.settings.deleteAllTransactions : t.settings.dangerResetTitle}
              onClose={() => setDangerAction(null)} closeDisabled={dangerLoading} danger
            />
            <p className="dlg-text">
              {dangerAction === 'reset' ? t.settings.dangerResetDesc : t.settings.dangerDeleteDesc}
            </p>
            {dangerError && (
              <p role="alert" className="dlg-text" style={{ color: 'var(--aurora-rose)' }}>{dangerError}</p>
            )}
            {dangerAction === 'reset' && (
              <div style={{ marginBottom: 4 }}>
                <label htmlFor="danger-confirm" className="dlg-text" style={{ display: 'block', marginBottom: 6 }}>
                  {t.settings.dangerResetConfirmLabel}
                </label>
                <input
                  id="danger-confirm"
                  type="text"
                  placeholder={t.settings.resetConfirmWord}
                  value={dangerConfirmText}
                  onChange={e => setDangerConfirmText(e.target.value)}
                  style={{ height: 44, width: '100%', background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 10, color: 'var(--aurora-hi)', fontSize: 14, padding: '0 14px', outline: 'none', fontFamily: "'Manrope', sans-serif", boxSizing: 'border-box' }}
                />
              </div>
            )}
            <div className="dlg-foot">
              <button
                type="button"
                onClick={() => setDangerAction(null)}
                style={{ flex: 1, minHeight: 46, borderRadius: 14, border: '1px solid transparent', background: 'var(--aurora-glass)', color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={executeDangerAction}
                disabled={dangerLoading || (dangerAction === 'reset' && dangerConfirmText.trim().toUpperCase() !== t.settings.resetConfirmWord)}
                className="disabled:opacity-40 disabled:cursor-not-allowed"
                style={{ flex: 1, minHeight: 46, borderRadius: 14, border: 'none', background: 'linear-gradient(135deg,#FB7185,#e11d48)', color: '#fff', fontFamily: "'Manrope', sans-serif", fontSize: 14, fontWeight: 700 }}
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
        <div className="dlg-overlay fade-in" onClick={() => setDeactivationModalOpen(false)}>
          <div ref={deactivationModalPanelRef} {...deactivationModalDialogProps} className="dlg dlg-in" onClick={e => e.stopPropagation()}>
            <DialogHeader title={t.settings.deactivationSection} onClose={() => setDeactivationModalOpen(false)} />
            {/* Each action closes this sheet first: its dialog is rendered earlier in the
                tree with the same z-index, so it would otherwise open hidden behind it. */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <ChevronRow
                danger
                label={t.settings.deleteAllTransactions} sublabel={t.settings.deleteAllTransactionsSub}
                onClick={() => { setDeactivationModalOpen(false); setDangerAction('transactions'); setDangerConfirmText('') }}
              />
              <ChevronRow
                danger
                label={t.settings.resetAppLabel} sublabel={t.settings.resetAppSub}
                onClick={() => { setDeactivationModalOpen(false); setDangerAction('reset'); setDangerConfirmText('') }}
              />
              <ChevronRow
                danger
                label={t.settings.deactivateAccount} sublabel={t.settings.deactivateSub}
                onClick={() => { setDeactivationModalOpen(false); setDeactivateOpen(true) }}
              />
              <ChevronRow
                danger
                label={t.settings.deleteAccount} sublabel={t.settings.deleteAccountSub}
                onClick={() => { setDeactivationModalOpen(false); setDeleteOpen(true) }}
              />
            </div>
          </div>
        </div>
      )}

      {/* ── TRACKING DATE MODAL ── */}
      <CompactModal
        open={trackingModalOpen} onClose={() => setTrackingModalOpen(false)}
        icon={CalendarRange} iconColor="var(--aurora-cyan)" iconBg="color-mix(in srgb, var(--aurora-cyan) 14%, transparent)"
        title={t.settings.trackingStartLabel}
        onSubmit={handleSaveTrackingDate}
        submitting={trackingSaving}
        maxWidth={380}
        onDelete={user?.tracking_start_date ? handleClearTrackingDate : undefined}
        deleteLabel={t.settings.trackingClear}
      >
        <p className="dlg-text" style={{ margin: 0 }}>{t.settings.trackingStartDesc}</p>
        <DateInput value={trackingDate} onChange={setTrackingDate} />
        {trackingOk && (
          <p role="status" style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-emerald)', margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}><Check size={13} /> {t.settings.trackingSaved}</p>
        )}
      </CompactModal>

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
        currentLength={pinLength}
        identityCheck={hasPin ? 'pin' : (user?.has_password ? 'password' : (user?.has_google ? 'google' : null))}
        onSetPin={async (pin, identity) => {
          await setupPin(pin, identity?.currentPassword, identity?.currentPin, identity?.googleAccessToken)
        }}
      />

    </div>
  )
}
