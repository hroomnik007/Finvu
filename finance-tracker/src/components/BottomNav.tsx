import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Home, TrendingUp, Settings, Search, PiggyBank, MoreHorizontal, CalendarRange, Plus, Users } from 'lucide-react'
import type { Page } from '../App'
import { useTranslation } from '../i18n'
import { fadeAway, reducedMotion } from '../utils/slideIn'
import { useInstant } from '../hooks/useInstant'
import { useAuth } from '../context/AuthContext'
import { useScrollCollapse } from '../hooks/useScrollCollapse'
import { activeBottomTab, BOTTOM_TABS, moreMenuPages, type BottomTabId } from '../utils/bottomNav'

interface BottomNavProps {
  current: Page
  onChange: (page: Page) => void
  /** The "+" in the middle of the bar: adds a record (replaced the floating button). */
  onAdd: () => void
}

const CardIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="5" width="20" height="14" rx="2"/>
    <line x1="2" y1="10" x2="22" y2="10"/>
  </svg>
)

export function BottomNav({ current: page, onChange, onAdd }: BottomNavProps) {
  const [current, show] = useInstant(page, onChange)
  const { t } = useTranslation()
  const { user } = useAuth()
  const householdEnabled = user?.household_enabled ?? false
  const savingsEnabled = user?.savings_enabled ?? false

  // The "Viac" sheet remembers the page it was opened on, so any navigation
  // (a tab, a link in the page, the back button) closes it without an effect.
  const [menuOpenedOn, setMenuOpenedOn] = useState<Page | null>(null)
  const openMenu: 'more' | null = menuOpenedOn === current ? 'more' : null
  const setOpenMenu = (m: 'more' | null) => setMenuOpenedOn(m ? current : null)
  const collapsed = useScrollCollapse()
  const tabs = BOTTOM_TABS
  const active = activeBottomTab(current)

  // The soft pill glides to the tab in use. Placed straight on the element: the
  // tabs also change width while the bar shrinks, and that must not re-render it
  const navRef = useRef<HTMLElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)
  const pillAt = useRef<number | null>(null)
  const lit = openMenu ?? active
  useLayoutEffect(() => {
    const nav = navRef.current
    const pill = pillRef.current
    if (!nav || !pill) return
    const place = () => {
      const tab = nav.querySelector<HTMLElement>('[data-lit]')
      if (!tab) return
      pill.style.width = `${tab.offsetWidth}px`
      pill.style.height = `${tab.offsetHeight}px`
      pill.style.transform = `translate(${tab.offsetLeft}px, ${tab.offsetTop}px)`
    }
    // "+" stands between the tabs: to its other side the pill does not travel
    // across it, it goes out here and lights up there
    const to = nav.querySelector<HTMLElement>('[data-lit]')?.offsetLeft ?? 0
    const plusAt = nav.querySelector<HTMLElement>('[data-plus]')?.offsetLeft ?? 0
    const from = pillAt.current
    pillAt.current = to
    const across = from !== null && from < plusAt !== to < plusAt
    pill.style.transition = across ? 'none' : ''
    if (across && !reducedMotion()) {
      const left = pill.cloneNode() as HTMLElement
      pill.before(left)
      left.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out', fill: 'forwards' })
      window.setTimeout(() => left.remove(), 160)
      pill.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' })
    }
    place()
    let gliding = !across
    const done = window.setTimeout(() => { gliding = false }, 320)
    const ro = new ResizeObserver(() => {
      if (!gliding) pill.style.transition = 'none'
      place()
    })
    for (const tab of nav.querySelectorAll('button')) ro.observe(tab)
    return () => { window.clearTimeout(done); ro.disconnect() }
  }, [lit])

  const menuRef = useRef<HTMLDivElement>(null)
  const backdropRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!openMenu) return
    const shown = [backdropRef.current, menuRef.current]
    return () => fadeAway(...shown)
  }, [openMenu])

  useEffect(() => {
    if (!openMenu) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpenedOn(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openMenu])

  const submenuCardStyle: React.CSSProperties = {
    position: 'fixed',
    bottom: 'calc(var(--nav-clearance) + 8px)',
    left: '20px',
    right: '20px',
    background: 'var(--aurora-panel)',
    borderRadius: '22px',
    padding: '10px 8px 8px',
    zIndex: 99,
    boxShadow: 'var(--aurora-nav-shadow)',
  }

  const dragHandle = (
    <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
      <div style={{ width: 36, height: 4, borderRadius: 2, background: 'var(--aurora-track)' }} />
    </div>
  )

  const pageItem: Record<string, { icon: React.ReactNode; label: string }> = {
    household: { icon: <Users size={16} aria-hidden />, label: t.nav.household },
    search: { icon: <Search size={16} aria-hidden />, label: t.nav.search },
    savings: { icon: <PiggyBank size={16} aria-hidden />, label: t.nav.savings },
    annual: { icon: <CalendarRange size={16} aria-hidden />, label: t.nav.annual },
    settings: { icon: <Settings size={16} aria-hidden />, label: t.nav.settings },
  }

  function go(page: Page) {
    setOpenMenu(null)
    show(page)
  }

  const menu = openMenu && (
    <>
      <div ref={backdropRef} className="nav-menu-backdrop" onClick={() => setOpenMenu(null)} />
      <div
        ref={menuRef}
        id="bottom-nav-menu-more"
        role="menu"
        className="menu-in"
        aria-label={t.nav.more}
        style={submenuCardStyle}
      >
        {dragHandle}
        {moreMenuPages({ savingsEnabled, householdEnabled }).map(page => {
          const on = current === page
          return (
            <button
              key={page}
              role="menuitem"
              aria-current={on ? 'page' : undefined}
              onClick={() => go(page)}
              style={{
                display: 'flex', alignItems: 'center', gap: '12px', width: '100%', padding: '12px 16px',
                background: on ? 'var(--aurora-fill)' : 'transparent',
                border: 'none', borderRadius: '12px',
                color: on ? 'var(--aurora-on-fill)' : 'var(--aurora-lo)',
                fontSize: '14px', fontFamily: "'Manrope', sans-serif", fontWeight: on ? 600 : 500,
                cursor: 'pointer', textAlign: 'left',
              }}
            >
              {pageItem[page].icon}
              {pageItem[page].label}
            </button>
          )
        })}
      </div>
    </>
  )

  const tabDef: Record<BottomTabId, { icon: React.ReactNode; label: string; onClick: () => void; menu?: 'more' }> = {
    dashboard: { icon: <Home size={20} aria-hidden />, label: t.nav.overview, onClick: () => go('dashboard') },
    income: { icon: <TrendingUp size={20} aria-hidden />, label: t.nav.income, onClick: () => go('income') },
    // Straight to the one-off expenses; Fixed and Categories are a switch at the top of the page (ExpenseTabs)
    expenses: { icon: <CardIcon />, label: t.nav.expenses, onClick: () => go('variable-expenses') },
    more: { icon: <MoreHorizontal size={20} aria-hidden />, label: t.nav.more, menu: 'more', onClick: () => setOpenMenu(openMenu ? null : 'more') },
  }

  return (
    <>
      {menu}

      <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 50, display: 'flex', justifyContent: 'center' }}>
        <nav
          ref={navRef}
          className="bottom-nav-bar"
          aria-label={t.nav.appName}
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            background: 'var(--aurora-card)',
            // Fixed inner padding: the home indicator inset goes into the
            // margin below, so the pill keeps its shape on iPhone.
            padding: collapsed ? '6px 10px' : '7px 10px',
            width: collapsed ? 'auto' : 'calc(100% - 32px)',
            maxWidth: collapsed ? 320 : 480,
            borderRadius: 999,
            marginBottom: 'calc(var(--nav-gap) + var(--safe-bottom))',
            boxShadow: 'var(--aurora-nav-shadow)',
            gap: collapsed ? 0 : 4,
            transition: 'width 0.35s cubic-bezier(0.4,0,0.2,1), max-width 0.35s cubic-bezier(0.4,0,0.2,1), padding 0.35s cubic-bezier(0.4,0,0.2,1), gap 0.3s ease',
          }}
        >
          <span ref={pillRef} className="nav-glide" aria-hidden />
          {tabs.map((id, i) => {
            const d = tabDef[id]
            // "+" sits in the middle of the bar, always in the same place
            const plus = i === Math.floor(tabs.length / 2) && (
              <button
                key="add"
                data-plus
                type="button"
                onClick={() => { setOpenMenu(null); onAdd() }}
                aria-label={t.fab.title}
                title={t.fab.title}
                style={{
                  flex: '0 0 auto', width: collapsed ? 40 : 52, height: collapsed ? 40 : 52, margin: collapsed ? '0 4px' : '0 6px',
                  borderRadius: '50%', border: 'none', cursor: 'pointer', color: 'var(--aurora-on-fill)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: 'var(--aurora-fill)',
                  transition: 'width 0.3s cubic-bezier(0.4,0,0.2,1), height 0.3s cubic-bezier(0.4,0,0.2,1)',
                }}
              >
                <Plus size={collapsed ? 20 : 24} strokeWidth={2.4} aria-hidden />
              </button>
            )
            // An open menu takes the highlight; otherwise the current page's tab.
            const isActive = openMenu ? openMenu === id : active === id
            return [plus, (
              <NavTab
                key={id}
                active={isActive}
                current={!d.menu && active === id}
                collapsed={collapsed}
                icon={d.icon}
                label={d.label}
                onClick={d.onClick}
                menuId={d.menu ? `bottom-nav-menu-${d.menu}` : undefined}
                expanded={d.menu ? openMenu === d.menu : undefined}
              />
            )]
          })}
        </nav>
      </div>
    </>
  )
}

function NavTab({
  active,
  current,
  collapsed,
  icon,
  label,
  onClick,
  menuId,
  expanded,
}: {
  active: boolean
  current: boolean
  collapsed: boolean
  icon: React.ReactNode
  label: string
  onClick: () => void
  menuId?: string
  expanded?: boolean
}) {
  // Expanded: every tab shows icon-above-label. Collapsed: icon only.
  // The active tab is only darker / brighter than the rest.
  const showLabel = !collapsed
  return (
    <button
      onClick={onClick}
      data-lit={active || undefined}
      aria-label={label}
      aria-current={current ? 'page' : undefined}
      aria-haspopup={menuId ? 'menu' : undefined}
      aria-expanded={menuId ? !!expanded : undefined}
      aria-controls={menuId && expanded ? menuId : undefined}
      style={{
        flex: collapsed ? '0 0 auto' : 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 0,
        padding: collapsed ? '4px 8px' : '3px 4px 5px',
        borderRadius: collapsed ? 999 : 16,
        position: 'relative',
        fontSize: 12,
        fontWeight: active ? 700 : 600,
        color: active ? 'var(--aurora-hi)' : 'var(--aurora-faint)',
        cursor: 'pointer',
        fontFamily: "'Manrope', sans-serif",
        background: 'transparent',
        border: 'none',
        whiteSpace: 'nowrap',
        transition: 'flex-basis 0.3s cubic-bezier(0.4,0,0.2,1), padding 0.3s cubic-bezier(0.4,0,0.2,1), background 0.3s ease, color 0.2s ease, gap 0.3s ease',
      }}
    >
      <div style={{
        width: 32, height: 32,
        borderRadius: 10,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        flexShrink: 0,
      }}>
        {icon}
      </div>
      <span style={{
        display: 'inline-block',
        maxWidth: showLabel ? 'none' : 0,
        // Collapse the label's vertical footprint too — otherwise its line box
        // still occupies height in the icon-only state and the icon is pushed
        // above the tab's vertical centre.
        maxHeight: showLabel ? 16 : 0,
        lineHeight: showLabel ? 1.2 : 0,
        opacity: showLabel ? 1 : 0,
        overflow: 'hidden',
        transition: 'max-width 0.3s cubic-bezier(0.4,0,0.2,1), max-height 0.3s cubic-bezier(0.4,0,0.2,1), opacity 0.2s ease',
      }}>
        {label}
      </span>
    </button>
  )
}
