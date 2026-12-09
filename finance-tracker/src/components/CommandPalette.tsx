import { useState, useEffect, useRef } from 'react'
import { CalendarRange, LayoutDashboard, PiggyBank, Plus, Receipt, Repeat, Search, Settings, SunMoon, Tag, TrendingUp, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Page } from '../App'
import { useAuth } from '../context/AuthContext'
import { useTranslation } from '../i18n'
import { useFormatters } from '../hooks/useFormatters'
import { useModalA11y } from '../hooks/useModalA11y'

interface TxnSearchItem {
  id: string
  label: string
  amount: number
  date: string
  type: 'income' | 'expense'
}

interface CommandPaletteProps {
  open: boolean
  onClose: () => void
  onNavigate: (page: Page) => void
  onAdd: (type: string) => void
  onToggleTheme: () => void
  transactions?: TxnSearchItem[]
  onTransactionNavigate?: (type: 'income' | 'expense') => void
}

interface PaletteAction {
  kind: 'nav' | 'act'
  id: string
  label: string
  /** English keyword: matched by the search, not shown */
  hint: string
  icon: LucideIcon
  action: () => void
}

interface PaletteItem extends PaletteAction {
  _i: number
}


export function CommandPalette({ open, onClose, onNavigate, onAdd, onToggleTheme, transactions = [], onTransactionNavigate }: CommandPaletteProps) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { formatAmount, formatDate } = useFormatters()
  const [query, setQuery] = useState('')
  const [selIdx, setSelIdx] = useState(0)
  const inpRef = useRef<HTMLInputElement>(null)
  const { panelRef, titleId, dialogProps } = useModalA11y({ open, onClose, initialFocus: inpRef })

  // Empty search on every open, set during render (no stale first frame)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) { setQuery(''); setSelIdx(0) }
  }
  useEffect(() => {
    if (open) setTimeout(() => inpRef.current?.focus(), 50)
  }, [open])

  const actions: PaletteAction[] = [
    { kind: 'nav', id: 'dashboard', label: t.nav.overview, hint: 'Dashboard', icon: LayoutDashboard, action: () => onNavigate('dashboard') },
    { kind: 'nav', id: 'income', label: t.nav.income, hint: 'Income', icon: TrendingUp, action: () => onNavigate('income') },
    { kind: 'nav', id: 'variable-expenses', label: t.palette.variableExpenses, hint: 'Variable', icon: Receipt, action: () => onNavigate('variable-expenses') },
    { kind: 'nav', id: 'fixed-expenses', label: t.palette.fixedExpenses, hint: 'Fixed', icon: Repeat, action: () => onNavigate('fixed-expenses') },
    { kind: 'nav', id: 'search', label: t.nav.search, hint: 'Search', icon: Search, action: () => onNavigate('search') },
    { kind: 'nav', id: 'annual', label: t.nav.annual, hint: 'Annual', icon: CalendarRange, action: () => onNavigate('annual') },
    { kind: 'nav', id: 'categories', label: t.nav.categories, hint: 'Categories', icon: Tag, action: () => onNavigate('categories') },
    ...(user?.household_enabled ? [{ kind: 'nav' as const, id: 'household', label: t.nav.household, hint: 'Household', icon: Users, action: () => onNavigate('household') }] : []),
    ...(user?.savings_enabled ? [{ kind: 'nav' as const, id: 'savings', label: t.nav.savings, hint: 'Savings', icon: PiggyBank, action: () => onNavigate('savings') }] : []),
    { kind: 'nav', id: 'settings', label: t.nav.settings, hint: 'Settings', icon: Settings, action: () => onNavigate('settings') },
    { kind: 'act', id: 'add-exp', label: t.expenses.variable.add, hint: 'New expense', icon: Plus, action: () => onAdd('expense') },
    { kind: 'act', id: 'add-inc', label: t.income.add, hint: 'New income', icon: Plus, action: () => onAdd('income') },
    { kind: 'act', id: 'toggle-theme', label: t.palette.toggleTheme, hint: 'Theme', icon: SunMoon, action: onToggleTheme },
  ]

  const q = query.toLowerCase().trim()
  const filteredActions = q
    ? actions.filter(a => a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q))
    : actions

  const txnMatches: TxnSearchItem[] = q.length >= 2
    ? transactions.filter(txn => txn.label.toLowerCase().includes(q)).slice(0, 5)
    : []

  const allItems: PaletteItem[] = filteredActions.map((a, i) => ({ ...a, _i: i }))
  const totalItems = allItems.length + txnMatches.length

  const trigger = (item: PaletteItem) => {
    item.action()
    onClose()
  }

  const triggerTxn = (t: TxnSearchItem) => {
    onTransactionNavigate?.(t.type)
    onClose()
  }

  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSelIdx(i => Math.min(i + 1, totalItems - 1)) }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setSelIdx(i => Math.max(i - 1, 0)) }
      else if (e.key === 'Enter') {
        e.preventDefault()
        if (selIdx < allItems.length) { if (allItems[selIdx]) trigger(allItems[selIdx]) }
        else { const txnItem = txnMatches[selIdx - allItems.length]; if (txnItem) triggerTxn(txnItem) }
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, allItems, txnMatches, selIdx])

  if (!open) return null

  const sectionTitle = (label: string) => (
    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text3)', padding: '10px 16px 4px' }}>{label}</div>
  )

  let curSection: string | null = null
  const rows: React.ReactNode[] = []
  allItems.forEach((item, i) => {
    const section = item.kind === 'nav' ? t.palette.navigation : t.palette.actions
    if (section !== curSection) {
      rows.push(<div key={'s-' + section}>{sectionTitle(section)}</div>)
      curSection = section
    }
    const sel = selIdx === i
    rows.push(
      <div
        key={item.id}
        onClick={() => trigger(item)}
        onMouseEnter={() => setSelIdx(i)}
        style={{
          display: 'flex', alignItems: 'center', gap: 11, padding: '9px 16px', cursor: 'pointer',
          background: sel ? 'color-mix(in srgb, var(--aurora-violet) 13%, transparent)' : 'transparent',
          borderLeft: sel ? '2px solid var(--violet)' : '2px solid transparent',
          transition: 'background 0.08s',
        }}
      >
        <span style={{ width: 22, display: 'flex', justifyContent: 'center', color: 'var(--text3)' }}><item.icon size={16} aria-hidden /></span>
        <span style={{ flex: 1, fontSize: 13.5, color: 'var(--text)', fontWeight: sel ? 500 : 400 }}>{item.label}</span>
        {sel && <KbdKey label="↵" />}
      </div>
    )
  })

  if (txnMatches.length > 0) {
    rows.push(<div key="s-txn">{sectionTitle(t.palette.transactions)}</div>)
    txnMatches.forEach((txnItem, ti) => {
      const globalIdx = allItems.length + ti
      const sel = selIdx === globalIdx
      const isIncome = txnItem.type === 'income'
      const amtStr = `${txnItem.amount >= 0 ? '+' : '−'}${formatAmount(Math.abs(txnItem.amount))}`
      const dateStr = txnItem.date ? formatDate(txnItem.date.slice(0, 10)) : ''
      rows.push(
        <div
          key={'txn-' + txnItem.id}
          onClick={() => triggerTxn(txnItem)}
          onMouseEnter={() => setSelIdx(globalIdx)}
          style={{
            display: 'flex', alignItems: 'center', gap: 11, padding: '9px 16px', cursor: 'pointer',
            background: sel ? 'color-mix(in srgb, var(--aurora-violet) 13%, transparent)' : 'transparent',
            borderLeft: sel ? '2px solid var(--violet)' : '2px solid transparent',
            transition: 'background 0.08s',
          }}
        >
          <span style={{ fontSize: 15, width: 22, display: 'flex', justifyContent: 'center' }}>{isIncome ? '💰' : '🧾'}</span>
          <span style={{ flex: 1, fontSize: 13.5, color: 'var(--text)', fontWeight: sel ? 500 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{txnItem.label}</span>
          <span style={{ fontSize: 12, fontFamily: "'DM Mono',monospace", color: 'var(--text3)', flexShrink: 0 }}>{amtStr}</span>
          <span style={{ fontSize: 12, color: 'var(--text3)', fontFamily: "'DM Mono',monospace", flexShrink: 0 }}>{dateStr}</span>
          {sel && <KbdKey label="↵" />}
        </div>
      )
    })
  }

  // Shortcut list under the commands (only without a query: it is a reference, not a result)
  if (!q) {
    rows.push(<div key="s-shortcuts">{sectionTitle(t.palette.shortcuts)}</div>)
    const shortcuts: [string[], string][] = [
      [['←'], t.palette.scCollapse],
      [['→'], t.palette.scExpand],
      [['N'], t.expenses.variable.add],
      [['P'], t.income.add],
      [['/'], t.nav.search],
      [['Ctrl', 'K'], t.palette.scPalette],
    ]
    shortcuts.forEach(([keys, label]) => rows.push(
      <div key={'sc-' + keys.join('')} style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '6px 16px' }}>
        <span style={{ flex: 1, fontSize: 13, color: 'var(--text2)' }}>{label}</span>
        <span style={{ display: 'inline-flex', gap: 4 }}>{keys.map(k => <KbdKey key={k} label={k} />)}</span>
      </div>
    ))
  }

  return (
    <div
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(8,6,14,0.65)', backdropFilter: 'blur(6px)', zIndex: 500, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '15vh' }}
    >
      <div
        ref={panelRef}
        {...dialogProps}
        onClick={e => e.stopPropagation()}
        style={{
          outline: 'none',
          width: 'min(580px, 92vw)', background: 'var(--bg2)',
          border: '1px solid var(--border2)', borderRadius: 16,
          boxShadow: '0 24px 64px rgba(0,0,0,0.55)', overflow: 'hidden',
          animation: 'paletteIn 0.18s cubic-bezier(0.34,1.1,0.64,1)',
        }}
      >
        <h2 id={titleId} className="sr-only">{t.palette.placeholder}</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="var(--text3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
            <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            ref={inpRef}
            type="text"
            value={query}
            onChange={e => { setQuery(e.target.value); setSelIdx(0) }}
            placeholder={t.palette.placeholder}
            aria-label={t.palette.placeholder}
            style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', color: 'var(--text)', fontSize: 15, fontFamily: "'DM Sans', sans-serif" }}
          />
          <KbdKey label="esc" />
        </div>
        <div style={{ maxHeight: '50vh', overflowY: 'auto', padding: '4px 0 8px' }}>
          {rows.length > 0 ? rows : (
            <div style={{ padding: '28px 16px', textAlign: 'center' }}>
              <p style={{ fontSize: 24, marginBottom: 8 }}>🔍</p>
              <p style={{ fontSize: 13, color: 'var(--text3)' }}>{t.palette.noResults.replace('{query}', query)}</p>
            </div>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 16px', borderTop: '1px solid var(--border)', background: 'var(--bg)', fontSize: 12, color: 'var(--text3)' }}>
          <div style={{ display: 'flex', gap: 14 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><KbdKey label="↑↓" /> {t.palette.moveHint}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><KbdKey label="↵" /> {t.palette.selectHint}</span>
          </div>
          <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><KbdKey label="⌘K" /> {t.palette.openHint}</span>
        </div>
      </div>
    </div>
  )
}

function KbdKey({ label }: { label: string }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      padding: '1px 5px', borderRadius: 4, fontSize: 12, fontFamily: "'DM Mono', monospace",
      background: 'var(--bg3)', border: '1px solid var(--border2)', color: 'var(--text3)',
    }}>{label}</span>
  )
}
