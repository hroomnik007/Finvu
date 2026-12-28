import { useState, useEffect, useMemo, useRef } from 'react'
import type { CSSProperties } from 'react'
import type { Page } from '../App'
import { ChevronLeft, ChevronRight, ChevronDown, Sun, Moon, Search } from 'lucide-react'
import { useTranslation } from '../i18n'
import { useAuth } from '../context/AuthContext'
import { usePersonColors } from '../hooks/usePersonColors'
import { isPhotoUrl, avatarSrc, monogramGradientFor } from '../utils/avatar'
import { NotificationCenter } from './NotificationCenter'
import type { ProfileOrigin } from '../pages/Profile'
import { clickable } from '../a11y/clickable'

const MONTH_PAGES: Page[] = ['dashboard', 'income', 'variable-expenses', 'fixed-expenses', 'household']

interface TopbarProps {
  page: Page
  month: number
  year: number
  onMonthChange: (month: number, year: number) => void
  dashView: 'personal' | 'family'
  onDashViewChange: (v: 'personal' | 'family') => void
  /** The avatar's centre and size: the phone profile grows out of it (PR) */
  onOpenProfile: (origin?: ProfileOrigin) => void
  onOpenAdd?: () => void
  onNavigate?: (page: Page) => void
  onToggleTheme: () => void
}

export function Topbar({ page, month, year, onMonthChange, dashView, onDashViewChange, onOpenProfile, onOpenAdd, onNavigate, onToggleTheme }: TopbarProps) {
  const { t } = useTranslation()
  const { user } = useAuth()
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
  // Hľadať only searches: no Pridať there (phone or desktop)
  const showAdd = !(['household', 'settings', 'search'] as string[]).includes(page)

  const minDate = useMemo(() => {
    const src = user?.tracking_start_date ?? user?.createdAt
    if (src) {
      const d = new Date(src)
      return { year: d.getFullYear(), month: d.getMonth() + 1 }
    }
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() + 1 }
  }, [user])

  const canGoPrev = year > minDate.year || (year === minDate.year && month > minDate.month)

  const prevMonth = () => {
    if (!canGoPrev) return
    if (month === 1) onMonthChange(12, year - 1)
    else onMonthChange(month - 1, year)
  }
  const nextMonth = () => {
    if (month === 12) onMonthChange(1, year + 1)
    else onMonthChange(month + 1, year)
  }

  const divider = (
    <div style={{ width: 1, height: 24, background: 'var(--aurora-gline)', flexShrink: 0 }} />
  )

  const logoMark = (size: number) => (
    <img
      src="/logo.svg"
      alt="Finvu"
      {...clickable(() => { window.location.hash = 'dashboard' }, 'link')}
      style={{ width: size, height: size, flexShrink: 0, cursor: 'pointer' }}
    />
  )

  const monthNav = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 2, background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 20, padding: 3, flexShrink: 0 }}>
      <button
        type="button"
        className="hit-44"
        onClick={prevMonth}
        disabled={!canGoPrev}
        aria-label={t.common.prevMonth}
        title={t.common.prevMonth}
        style={{ width: 26, height: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', border: 'none', cursor: canGoPrev ? 'pointer' : 'default', color: canGoPrev ? 'var(--aurora-lo)' : 'var(--aurora-faint)', borderRadius: 7 }}
        onMouseEnter={e => { if (canGoPrev) (e.currentTarget as HTMLElement).style.background = 'var(--aurora-hover)' }}
        onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'transparent' }}
      >
        <ChevronLeft size={14} />
      </button>
      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", whiteSpace: 'nowrap', padding: '0 8px', minWidth: 96, textAlign: 'center' }}>
        {t.months[month - 1]} {year}
      </span>
      <button type="button" className="hit-44" onClick={nextMonth} aria-label={t.common.nextMonth} title={t.common.nextMonth} style={{ width: 26, height: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--aurora-lo)', borderRadius: 7 }}
        onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'var(--aurora-hover)' }}
        onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'transparent' }}
      >
        <ChevronRight size={14} />
      </button>
    </div>
  )

  // Phone: the month is the heading of the row under the top bar; tapping it
  // opens a month grid (year ‹ › on top), arrows step one month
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
      onClick={dir < 0 ? prevMonth : nextMonth}
      disabled={dir < 0 && !canGoPrev}
      aria-label={dir < 0 ? t.common.prevMonth : t.common.nextMonth}
      style={{ width: 28, height: 28, display: 'grid', placeItems: 'center', background: 'transparent', border: 'none', borderRadius: 8, cursor: dir < 0 && !canGoPrev ? 'default' : 'pointer', color: dir < 0 && !canGoPrev ? 'var(--aurora-faint)' : 'var(--aurora-lo)', flexShrink: 0 }}
    >
      {dir < 0 ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
    </button>
  )
  const mobileMonth = (
    <div ref={pickerRef} style={{ position: 'relative', display: 'flex', alignItems: 'center', minWidth: 0 }}>
      {stepBtn(-1)}
      <button
        type="button"
        onClick={() => { setPickerYear(year); setPickerOpen(!pickerOpen) }}
        aria-haspopup="dialog"
        aria-expanded={pickerOpen}
        aria-label={`${t.common.chooseMonth}: ${t.months[month - 1]} ${year}`}
        style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, background: 'transparent', border: 'none', cursor: 'pointer', padding: '4px 2px', color: 'var(--aurora-hi)' }}
      >
        <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 17, fontWeight: 700, letterSpacing: '-0.2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {t.months[month - 1]} {year}
        </span>
        <ChevronDown size={15} color="var(--aurora-lo)" style={{ flexShrink: 0, transform: pickerOpen ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
      </button>
      {stepBtn(1)}
      {pickerOpen && (
        <div role="dialog" aria-label={t.common.chooseMonth} style={{
          position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 60, width: 264, padding: 12,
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
                  onClick={() => { setPickerOpen(false); onMonthChange(i + 1, pickerYear) }}
                  style={{
                    height: 36, borderRadius: 10, border: 'none', cursor: off ? 'default' : 'pointer',
                    fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: on ? 700 : 500,
                    background: on ? 'linear-gradient(135deg,var(--aurora-violet),var(--aurora-fuchsia))' : 'transparent',
                    color: on ? '#fff' : off ? 'var(--aurora-faint)' : 'var(--aurora-hi)',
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
    <div role="group" aria-label={t.common.viewScope} style={{ display: 'flex', borderRadius: 20, background: 'var(--aurora-glass)', border: '1px solid transparent', padding: 2, gap: 2 }}>
      {(['personal', 'family'] as const).map(v => (
        <button
          key={v}
          type="button"
          className="hit-44"
          aria-pressed={dashView === v}
          onClick={() => onDashViewChange(v)}
          style={{
            height: 26, padding: '0 10px', borderRadius: 18, fontSize: 13, fontWeight: 600, border: 'none', cursor: 'pointer',
            background: dashView === v ? 'linear-gradient(135deg,var(--aurora-violet),var(--aurora-fuchsia))' : 'transparent',
            color: dashView === v ? '#fff' : 'var(--aurora-lo)',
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
  const own = user && known(user.id) ? colorOf(user.id) : { from: 'var(--aurora-violet)', to: 'var(--aurora-fuchsia)' }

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
      if (!onNavigate) return
      e.preventDefault()
      onNavigate('search')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onNavigate])

  const searchBtn = (
    <button
      type="button"
      className="hit-44"
      onClick={() => onNavigate?.('search')}
      aria-label={t.nav.search}
      title={`${t.nav.search} (/)`}
      aria-current={page === 'search' ? 'page' : undefined}
      style={{
        width: 36, height: 36, borderRadius: '50%',
        background: page === 'search' ? 'var(--aurora-hover)' : 'var(--aurora-glass)',
        border: '1px solid transparent',
        cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: 'var(--aurora-lo)', flexShrink: 0,
      }}
    >
      <Search size={16} strokeWidth={1.8} />
    </button>
  )

  const themeToggleBtn = (
    <button
      type="button"
      className="hit-44"
      onClick={onToggleTheme}
      style={{
        width: 36, height: 36, borderRadius: '50%',
        background: 'var(--aurora-glass)',
        border: '1px solid transparent',
        cursor: 'pointer', display: 'flex',
        alignItems: 'center', justifyContent: 'center',
        color: 'var(--aurora-lo)', flexShrink: 0,
      }}
      title={theme === 'dark' ? t.auth.lightMode : t.auth.darkMode}
      aria-label={theme === 'dark' ? t.auth.switchToLight : t.auth.switchToDark}
    >
      {theme === 'dark' ? <Sun size={16} strokeWidth={1.8} /> : <Moon size={16} strokeWidth={1.8} />}
    </button>
  )

  const barStyle: CSSProperties = {
    // Transparent so the app shell's radial background glow shows through
    // continuously instead of a flat seam at the top-left where the topbar
    // meets the sidebar.
    background: 'transparent',
    borderBottom: '1px solid var(--aurora-gline)',
    flexShrink: 0,
  }

  return (
    <div style={barStyle}>
      {/* ── Desktop: streak (dashboard) | spacer | right controls ── */}
      <div
        className="hidden md:flex items-center"
        style={{ height: 64, padding: '0 20px', gap: 14 }}
      >
        <div style={{ flex: 1 }} />

        {/* Right: toggle + month nav + divider + add + theme + notifications + avatar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          {showToggle && familyToggle}
          {showMonth && monthNav}
          {(showMonth || showToggle) && divider}
          {showAdd && onOpenAdd && (
            <button
              onClick={onOpenAdd}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '6px 13px', borderRadius: 10,
                background: 'linear-gradient(135deg,var(--aurora-violet),var(--aurora-fuchsia))', color: 'white',
                border: 'none', fontSize: 13, fontWeight: 600, fontFamily: "'Outfit', sans-serif",
                boxShadow: '0 3px 12px color-mix(in srgb, var(--aurora-violet) 35%, transparent)',
                cursor: 'pointer', transition: 'all 0.15s', whiteSpace: 'nowrap',
              }}
              onMouseEnter={e => { e.currentTarget.style.opacity = '0.88'; e.currentTarget.style.transform = 'translateY(-1px)' }}
              onMouseLeave={e => { e.currentTarget.style.opacity = '1'; e.currentTarget.style.transform = 'translateY(0)' }}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
              {t.common.add}
            </button>
          )}
          {searchBtn}
          {themeToggleBtn}
          <NotificationCenter onNavigate={onNavigate} />
          {avatarEl(46)}
        </div>
      </div>

      {/* ── Mobile: row 1 always + row 2 conditionally ── */}
      <div className="md:hidden" style={{ paddingTop: 'max(20px, var(--safe-top))' }}>
        {/* Row 1: logo | search + notifications + avatar (HL 2026-12-09: search as on desktop) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 52, padding: '0 14px' }}>
          {logoMark(36)}
          <div style={{ flex: 1 }} />
          {searchBtn}
          <NotificationCenter onNavigate={onNavigate} />
          {avatarEl(44)}
        </div>

        {/* Row 2: the month as the row's heading on the left, own/family on the right */}
        {(showMonth || showToggle) && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 10px 8px 8px', gap: 8 }}>
            {showMonth ? mobileMonth : <span />}
            {showToggle && familyToggle}
          </div>
        )}
      </div>
    </div>
  )
}
