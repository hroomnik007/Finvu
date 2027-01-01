import { useState, useEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import type { Page } from '../App'
import { ChevronLeft, ChevronRight, ChevronDown, Plus, Settings, Sun, Moon, Search, SlidersHorizontal } from 'lucide-react'
import { useTranslation } from '../i18n'
import { useAuth } from '../context/AuthContext'
import { usePersonColors } from '../hooks/usePersonColors'
import { isPhotoUrl, avatarSrc, monogramGradientFor } from '../utils/avatar'
import { UpdatingNote } from './UpdatingNote'
import { NotificationCenter } from './NotificationCenter'
import type { ProfileOrigin } from '../pages/Profile'
import { clickable } from '../a11y/clickable'
import { useFormatters } from '../hooks/useFormatters'
import { useSettingsContext } from '../context/SettingsContext'
import { EXPENSE_MENU_PAGES } from '../utils/bottomNav'
import { useInstant } from '../hooks/useInstant'
import { ExpenseTabs } from './ExpenseTabs'
import { requestArrange } from '../utils/addFormEvents'
import { firstMonthOf, monthIndex, stepMonth } from '../utils/monthRange'
import type { Translations } from '../i18n/sk'

const MONTH_PAGES: Page[] = ['dashboard', 'income', 'variable-expenses', 'fixed-expenses', 'household']

// From 18:00 until morning: "Dobrou noc" / "Good night" is a goodbye, not a greeting
function greeting(hour: number, t: Translations): string {
  if (hour >= 5 && hour < 12) return t.dashboard.greetingMorning
  if (hour >= 12 && hour < 18) return t.dashboard.greetingDay
  return t.dashboard.greetingEvening
}

interface TopbarProps {
  page: Page
  month: number
  year: number
  onMonthChange: (month: number, year: number) => void
  dashView: 'personal' | 'family'
  onDashViewChange: (v: 'personal' | 'family') => void
  /** The avatar's centre and size: the phone profile grows out of it (PR) */
  onOpenProfile: (origin?: ProfileOrigin) => void
  onOpenAdd: () => void
  onNavigate: (page: Page) => void
  onToggleTheme: () => void
  /** Desktop: the expense tabs stand next to the title, and so does what a page puts into `slotRef`. */
  isDesktop: boolean
  slotRef: (el: HTMLElement | null) => void
}

export function Topbar({ page, month: pageMonth, year: pageYear, onMonthChange, dashView: pageView, onDashViewChange, onOpenProfile, onOpenAdd, onNavigate, onToggleTheme, isDesktop, slotRef }: TopbarProps) {
  // The bar answers the tap at once, the page under it follows
  const [{ month, year }, goMonth] = useInstant({ month: pageMonth, year: pageYear }, next => onMonthChange(next.month, next.year))
  const [dashView, goView] = useInstant(pageView, onDashViewChange)
  const [lit, goPage] = useInstant(page, onNavigate)
  const { t } = useTranslation()
  const { user } = useAuth()
  const { formatLongDate } = useFormatters()
  const { profileName } = useSettingsContext()
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const current = document.documentElement.getAttribute('data-theme')
      return current === 'light' ? 'light' : 'dark'
    } catch { return 'dark' }
  })

  useEffect(() => {
    const observer = new MutationObserver(() => {
      const current = document.documentElement.getAttribute('data-theme') as 'dark' | 'light'
      if (current === 'dark' || current === 'light') setTheme(current)
    })
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])

  const householdEnabled = user?.household_enabled ?? false
  const showMonth = MONTH_PAGES.includes(page)
  // Only the overviews switch between own and family figures; Príjmy, Výdavky and
  // Kategórie are always the user's own (family data lives in Domácnosť)
  const showToggle = householdEnabled && (page === 'dashboard' || page === 'annual')
  // Hľadať only searches: no Pridať there. On phones the button is in the bottom bar
  const showAdd = !(['household', 'settings', 'search', 'annual'] as string[]).includes(page)

  const minDate = useMemo(() => firstMonthOf(user), [user])
  const canGoPrev = monthIndex(month, year) > monthIndex(minDate.month, minDate.year)
  const step = (dir: -1 | 1) => {
    if (dir < 0 && !canGoPrev) return
    goMonth(stepMonth(month, year, dir))
  }

  const logoMark = (size: number) => (
    <img
      src="/logo.svg"
      alt="Finvu"
      {...clickable(() => { window.location.hash = 'dashboard' }, 'link')}
      style={{ width: size, height: size, flexShrink: 0, cursor: 'pointer' }}
    />
  )

  // Tapping the month opens a month grid (year ‹ › on top), arrows step one month
  // The picker remembers where it was opened, so a new page or month closes it
  const pickerKey = `${page}|${year}-${month}`
  const [pickerOpenOn, setPickerOpenOn] = useState<string | null>(null)
  const pickerOpen = pickerOpenOn === pickerKey
  const setPickerOpen = (open: boolean) => setPickerOpenOn(open ? pickerKey : null)
  const [pickerYear, setPickerYear] = useState(year)
  const pickerRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!pickerOpen) return
    const onDown = (e: PointerEvent) => { if (!pickerRef.current?.contains(e.target as Node)) setPickerOpenOn(null) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPickerOpenOn(null) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey) }
  }, [pickerOpen])
  const beforeStart = (y: number, m: number) => y < minDate.year || (y === minDate.year && m < minDate.month)
  const stepBtn = (dir: -1 | 1) => (
    <button
      type="button"
      className="hit-44"
      onClick={() => step(dir)}
      disabled={dir < 0 && !canGoPrev}
      aria-label={dir < 0 ? t.common.prevMonth : t.common.nextMonth}
      style={{ width: 38, height: 42, display: 'grid', placeItems: 'center', background: 'transparent', border: 'none', borderRadius: 99, cursor: dir < 0 && !canGoPrev ? 'default' : 'pointer', color: dir < 0 && !canGoPrev ? 'var(--aurora-faint)' : 'var(--aurora-lo)', flexShrink: 0 }}
    >
      {dir < 0 ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
    </button>
  )
  const monthNav = (
    <div ref={pickerRef} className="top-pill" style={{ position: 'relative' }}>
      {stepBtn(-1)}
      <button
        type="button"
        onClick={() => { setPickerYear(year); setPickerOpen(!pickerOpen) }}
        aria-haspopup="dialog"
        aria-expanded={pickerOpen}
        aria-label={`${t.common.chooseMonth}: ${t.months[month - 1]} ${year}`}
        style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, background: 'transparent', border: 'none', cursor: 'pointer', padding: '4px 2px', color: 'var(--aurora-hi)' }}
      >
        <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {/* Beside the Moje/Rodinné switch a phone has room only for the short name */}
          {showToggle ? <><span className="lg:hidden">{t.monthsShort[month - 1]}</span><span className="hidden lg:inline">{t.months[month - 1]}</span></> : t.months[month - 1]} {year}
        </span>
        <ChevronDown size={15} color="var(--aurora-lo)" style={{ flexShrink: 0, transform: pickerOpen ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
      </button>
      {stepBtn(1)}
      {pickerOpen && (
        <div role="dialog" className="on-panel pop-in" aria-label={t.common.chooseMonth} style={{
          position: 'absolute', top: 'calc(100% + 6px)', ...(showToggle ? { left: 0 } : { right: 0 }), zIndex: 60, width: 264, padding: 12,
          borderRadius: 16, background: 'var(--aurora-panel)', border: '1px solid var(--aurora-gline)', boxShadow: 'var(--aurora-card-shadow)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <button type="button" className="hit-44" onClick={() => setPickerYear(y => y - 1)} disabled={pickerYear <= minDate.year} aria-label={t.common.prevYear}
              style={{ width: 28, height: 28, display: 'grid', placeItems: 'center', background: 'transparent', border: 'none', cursor: 'pointer', color: pickerYear <= minDate.year ? 'var(--aurora-faint)' : 'var(--aurora-lo)' }}>
              <ChevronLeft size={16} />
            </button>
            <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 15, fontWeight: 700, color: 'var(--aurora-hi)' }}>{pickerYear}</span>
            <button type="button" className="hit-44" onClick={() => setPickerYear(y => y + 1)} aria-label={t.common.nextYear}
              style={{ width: 28, height: 28, display: 'grid', placeItems: 'center', background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--aurora-lo)' }}>
              <ChevronRight size={16} />
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
            {t.monthsShort.map((label, i) => {
              const off = beforeStart(pickerYear, i + 1)
              const on = pickerYear === year && i + 1 === month
              return (
                <button
                  key={label}
                  type="button"
                  disabled={off}
                  aria-current={on ? 'date' : undefined}
                  onClick={() => { setPickerOpen(false); goMonth({ month: i + 1, year: pickerYear }) }}
                  style={{
                    height: 36, borderRadius: 10, border: 'none', cursor: off ? 'default' : 'pointer',
                    fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: on ? 700 : 500,
                    background: on ? 'var(--aurora-fill)' : 'transparent',
                    color: on ? 'var(--aurora-on-fill)' : off ? 'var(--aurora-faint)' : 'var(--aurora-hi)',
                  }}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )

  const familyToggle = (
    <div role="group" aria-label={t.common.viewScope} className="top-pill" style={{ padding: 3 }}>
      {(['personal', 'family'] as const).map(v => (
        <button
          key={v}
          type="button"
          className="hit-44"
          aria-pressed={dashView === v}
          onClick={() => goView(v)}
          style={{
            height: 38, padding: '0 13px', borderRadius: 99, fontSize: 14, fontWeight: 700, border: 'none', cursor: 'pointer',
            background: dashView === v ? 'var(--aurora-fill)' : 'transparent',
            color: dashView === v ? 'var(--aurora-on-fill)' : 'var(--aurora-lo)',
            fontFamily: "'Manrope', sans-serif",
            transition: 'all 0.15s',
          }}
        >
          {v === 'personal' ? t.dashboard.viewPersonal : t.dashboard.viewFamily}
        </button>
      ))}
    </div>
  )

  const avatarMonogram = monogramGradientFor(user?.avatarUrl)
  const { colorOf, known } = usePersonColors()
  const own = user && known(user.id) ? colorOf(user.id) : { from: '#7C3AED', to: '#C026D3' }

  const avatarEl = (size: number) => (
    <button
      type="button"
      onClick={e => { const r = e.currentTarget.getBoundingClientRect(); onOpenProfile({ x: r.left + r.width / 2, y: r.top + r.height / 2, size: r.width }) }}
      aria-label={t.nav.profile}
      title={t.nav.profile}
      style={{ width: size, height: size, borderRadius: '50%', overflow: 'hidden', background: isPhotoUrl(user?.avatarUrl) ? 'transparent' : avatarMonogram ? `linear-gradient(135deg,${avatarMonogram[0]},${avatarMonogram[1]})` : `linear-gradient(135deg,${own.from},${own.to})`, border: '1px solid var(--aurora-gline)', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
    >
      {isPhotoUrl(user?.avatarUrl) ? (
        <img src={avatarSrc(user!.avatarUrl!)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : avatarMonogram ? (
        <span style={{ color: '#fff', fontSize: size * 0.38, fontWeight: 700, fontFamily: "'Outfit', sans-serif" }}>
          {user?.name?.[0]?.toUpperCase() ?? '?'}
        </span>
      ) : user?.avatarUrl ? (
        <span style={{ fontSize: size * 0.5, lineHeight: 1 }}>{user.avatarUrl}</span>
      ) : (
        <span style={{ color: '#fff', fontSize: size * 0.38, fontWeight: 700, fontFamily: "'Outfit', sans-serif" }}>
          {user?.name?.[0]?.toUpperCase() ?? '?'}
        </span>
      )}
    </button>
  )

  // Search covers income and expenses, so it lives in the top bar (it was the
  // fourth item under Výdavky); "/" opens it from anywhere outside a text field
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return
      if (document.querySelector('[role="dialog"]')) return
      e.preventDefault()
      onNavigate('search')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onNavigate])

  const iconBtn = (label: string, icon: ReactNode, onClick: () => void, opts: { title?: string; current?: boolean; className?: string } = {}) => (
    <button
      type="button"
      className={`top-icon ${opts.className ?? ''}`}
      onClick={onClick}
      aria-label={label}
      title={opts.title ?? label}
      aria-current={opts.current ? 'page' : undefined}
    >
      {icon}
    </button>
  )
  const searchBtn = iconBtn(t.nav.search, <Search size={18} strokeWidth={1.8} />, () => onNavigate('search'), { title: `${t.nav.search} (/)`, current: page === 'search' })
  const settingsBtn = iconBtn(t.nav.settings, <Settings size={18} strokeWidth={1.8} />, () => onNavigate('settings'), { current: page === 'settings', className: 'hidden lg:flex' })
  const themeToggleBtn = iconBtn(
    theme === 'dark' ? t.auth.switchToLight : t.auth.switchToDark,
    theme === 'dark' ? <Sun size={18} strokeWidth={1.8} /> : <Moon size={18} strokeWidth={1.8} />,
    onToggleTheme,
    { title: theme === 'dark' ? t.auth.lightMode : t.auth.darkMode },
  )

  // Desktop: the main menu as pills (NV 2026-12-30, replaced the sidebar). The
  // three expense pages share one pill, ExpenseTabs under the bar switch them
  const inExpenses = EXPENSE_MENU_PAGES.includes(page)
  const navItems: { page: Page; label: string; on: boolean }[] = [
    { page: 'dashboard', label: t.nav.overview, on: lit === 'dashboard' || lit === 'month-close' },
    { page: 'income', label: t.nav.income, on: lit === 'income' },
    { page: 'variable-expenses', label: t.nav.expenses, on: EXPENSE_MENU_PAGES.includes(lit) },
    ...(user?.savings_enabled ? [{ page: 'savings' as const, label: t.nav.savings, on: lit === 'savings' }] : []),
    { page: 'annual', label: t.nav.annual, on: lit === 'annual' },
    ...(householdEnabled ? [{ page: 'household' as const, label: t.nav.household, on: lit === 'household' }] : []),
  ]

  const title: Partial<Record<Page, string>> = {
    income: t.nav.income,
    'variable-expenses': t.nav.expenses,
    'fixed-expenses': t.nav.expenses,
    categories: t.nav.expenses,
    savings: t.nav.savings,
    annual: t.annual.title,
    household: t.nav.household,
    search: t.search.title,
    settings: t.settings.title,
  }
  const now = new Date()
  // The first name is enough to greet with
  const firstName = (user?.name || profileName).trim().split(/\s+/)[0] ?? ''

  return (
    <div className="topbar">
      <div className="topbar-main">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          {logoMark(36)}
          <span className="topbar-name">Finvu</span>
          <UpdatingNote />
        </div>
        <nav className="topbar-nav" aria-label={t.nav.appName}>
          {navItems.map(item => (
            <button
              key={item.page}
              type="button"
              className={item.on ? 'nav-pill is-active' : 'nav-pill'}
              aria-current={item.on ? 'page' : undefined}
              onClick={() => goPage(item.page)}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {settingsBtn}
          {searchBtn}
          {themeToggleBtn}
          <NotificationCenter onNavigate={onNavigate} />
          {avatarEl(44)}
        </div>
      </div>

      {/* Page title left; the month and Pridať right. With the Moje/Rodinné
          switch the month moves to the left, the switch to the right edge
          (owner, 2026-12-30). The month
          close has its own heading, Settings on the phone too (list → section) */}
      {page !== 'month-close' && (
        <div className={page === 'settings' ? 'topbar-title hidden lg:flex' : 'topbar-title'}>
          {page === 'dashboard' ? (
            <div style={{ minWidth: 0 }}>
              <h1 className="sr-only">{t.nav.overview}</h1>
              <p className="topbar-h1">{greeting(now.getHours(), t)}{firstName ? `, ${firstName}` : ''}</p>
              <p className="topbar-date">{formatLongDate(now)}</p>
            </div>
          ) : (
            <h1 className="topbar-h1">{title[page]}</h1>
          )}
          {isDesktop && inExpenses && <ExpenseTabs current={page} onChange={onNavigate} />}
          {isDesktop && page === 'annual' && <div ref={slotRef} className="topbar-slot" />}
          <div className={showToggle && showMonth ? 'topbar-tools is-split' : 'topbar-tools'}>
            {showMonth && monthNav}
            {showToggle && familyToggle}
            {page === 'dashboard' && (
              <button type="button" className="top-pill topbar-arrange" onClick={requestArrange} aria-label={t.dashboard.arrange.title} title={t.dashboard.arrange.title}>
                <SlidersHorizontal size={18} strokeWidth={1.8} aria-hidden /> <span>{t.dashboard.arrange.title}</span>
              </button>
            )}
            {showAdd && (
              <button type="button" className="btn-primary topbar-add" onClick={onOpenAdd}>
                <Plus size={18} strokeWidth={2.2} aria-hidden /> {t.common.add}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
