import { useState, useMemo, useEffect, useCallback } from 'react'
import { usePageAdd } from '../hooks/usePageAdd'
import { EmptyStateAction } from '../components/EmptyStateAction'
import {
  Pencil, Trash2, Calendar, List as ListIcon, CheckCircle2, Tag, Repeat,
} from 'lucide-react'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import { useSaveFeedback } from '../hooks/useSaveFeedback'
import { CompactModal } from '../components/CompactModal'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { CsvImportModal } from '../components/CsvImportModal'
import { SubscriptionSuggestions } from '../components/SubscriptionSuggestions'
import type { PriceChange, SubscriptionSuggestion } from '../api/subscriptions'
import { peekFixedPrefill, clearFixedPrefill } from '../utils/fixedPrefill'
import { GlassCard } from '../components/GlassCard'
import { ListSkeleton, QueryError } from '../components/QueryState'
import { HeroCard, HeroFigure, HeroLedger } from '../components/HeroCard'
import { useFixedExpenses, isEndedInMonth, occursInMonth, monthlyEquivalent, isFixedExpenseDue } from '../hooks/useFixedExpenses'
import { monthlyReserve, upcomingIrregular } from '../utils/fixedReserve'
import { useVariableExpenses } from '../hooks/useVariableExpenses'
import { useCategories } from '../hooks/useCategories'
import { useFormatters } from '../hooks/useFormatters'
import { useCountUp } from '../hooks/useCountUp'
import { useTranslation } from '../i18n'
import { countdownBadge as countdownBadgeOf } from '../utils/countdown'
import type { FixedExpense, Category } from '../types'
import { DenseCard, DenseRow } from '../components/DenseList'
import { useOffline } from '../hooks/useOfflineQueue'
import { PendingBadge } from '../components/OfflineStatus'
import { rowActions } from '../utils/queuedRows'
import { showToast as notify } from '../lib/toastStore'
import { SwipeableRow } from '../components/SwipeableRow'
import { CATEGORY_ICON_MAP } from '../utils/categoryIcons'
import { CategoryPicker } from '../components/CategoryPicker'
import React from 'react'
import { AmountEntry } from '../components/AmountEntry'
import { decimalSeparator, formatAmountInput, parseAmountInput } from '../utils/amountInput'
import { ValidFromHint } from '../components/ValidFromHint'
import { todayISO } from '../utils/format'
import { useCategorySuggestion } from '../hooks/useCategorySuggestion'
import { SuggestedCategoryHint } from '../components/SuggestedCategoryHint'
import { pickerCategories } from '../utils/entryDefaults'
import { heatBg, heatInk, heatLevel, HEAT_LARGE_FROM } from '../utils/heatLevel'
import { useRowOwner } from '../hooks/useRowOwner'
import { MemberAvatar } from '../components/MemberAvatar'
import { chipColors } from '../utils/chip'

const FALLBACK_COLOR = '#6b7280'

function catBg(color: string) {
  return color + '26'
}

const pillStyle = (active: boolean): React.CSSProperties => ({
  display: 'inline-flex', alignItems: 'center', gap: 6,
  padding: '8px 14px', borderRadius: 14, fontSize: 12,
  fontWeight: 600, cursor: 'pointer',
  ...chipColors(active),
  fontFamily: "'Manrope', sans-serif", transition: 'all 0.15s', whiteSpace: 'nowrap',
  flexShrink: 0,
})

interface FixedExpensesPageProps {
  month: number
  year: number
  /** Moje / Rodinné from the top bar: the family view lists every member's bills (others read-only). */
  scope?: 'personal' | 'family'
}

export function FixedExpensesPage({ month, year, scope = 'personal' }: FixedExpensesPageProps) {
  const { fixedExpenses: allFixed, isLoading: listLoading, isError: listError, refetch: listRetry, addFixedExpense, updateFixedExpense, deleteFixedExpense, endFixedExpense } = useFixedExpenses(undefined, undefined, scope, true)
  const { isMine, ownerOf } = useRowOwner(scope)
  const listFailed = listError && allFixed.length === 0
  const nowYM = useMemo(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }, [])
  // Running items drive the totals and lists; ended ones sit in their own section
  const fixedExpenses = useMemo(() => allFixed.filter(e => !isEndedInMonth(e.endedOn, nowYM)), [allFixed, nowYM])
  const endedExpenses = useMemo(() => allFixed.filter(e => isEndedInMonth(e.endedOn, nowYM)), [allFixed, nowYM])
  const { variableExpenses } = useVariableExpenses(month, year, scope)
  const { categories } = useCategories()
  const { formatAmount, formatAmountParts, formatDate, formatPercent } = useFormatters()
  const { t, locale } = useTranslation()
  const offline = useOffline()
  const feedback = useSaveFeedback()
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true))
    return () => cancelAnimationFrame(id)
  }, [])

  const expenseCategories = useMemo(
    () => categories.filter(c => c.type === 'expense'),
    [categories]
  )

  // Lists show the stored category whatever its type; only the picker is limited.
  // Another member's bill carries the id of their own category: use its name / icon / colour
  const catOfRow = useCallback((e: FixedExpense): Pick<Category, 'name' | 'icon' | 'color'> | null =>
    categories.find(c => c.id === e.categoryId)
    ?? (e.categoryName ? { name: e.categoryName, icon: e.categoryIcon ?? '', color: e.categoryColor ?? FALLBACK_COLOR } : null),
  [categories])
  // Filters and totals group by category name, so the family view puts a
  // member's "Bývanie" together with yours (their rows carry their own ids)
  const catKey = useCallback((e: FixedExpense) => (catOfRow(e)?.name ?? '').trim().toLowerCase(), [catOfRow])

  // A subscription card on the dashboard can send us here with the form to prefill
  const [initialPrefill] = useState(peekFixedPrefill)
  useEffect(() => { clearFixedPrefill() }, [])
  const [sheetOpen, setSheetOpen] = useState(initialPrefill !== null)
  const [editing, setEditing] = useState<FixedExpense | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const pickerCats = useMemo(() => pickerCategories(categories, 'expense', editing?.categoryId), [categories, editing?.categoryId])
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null)
  const [activeCat, setActiveCat] = useState<string | null>(null)
  const [catPeriod, setCatPeriod] = useState<'month' | 'year'>('month')
  const [csvOpen, setCsvOpen] = useState(false)
  const [mobileView, setMobileView] = useState<'list' | 'calendar'>('list')
  const [selectedCalendarDay, setSelectedCalendarDay] = useState<number | null>(null)

  const [label, setLabel] = useState(initialPrefill?.name ?? '')
  const [amount, setAmount] = useState(initialPrefill ? formatAmountInput(initialPrefill.amount, decimalSeparator(locale)) : '')
  const [dayOfMonth, setDayOfMonth] = useState(String(initialPrefill?.dayOfMonth ?? 1))
  const [categoryId, setCategoryId] = useState<string>(initialPrefill?.categoryId ?? '')
  // Adding a detected subscription: its expected next charge, and the month it starts (YYYY-MM)
  const [suggestedStart, setSuggestedStart] = useState<string | null>(initialPrefill?.nextDate ?? null)
  const [startMonth, setStartMonth] = useState(initialPrefill?.nextDate.slice(0, 7) ?? nowYM)
  const suggestion = useCategorySuggestion({
    text: label,
    active: sheetOpen && !editing,
    currentId: categoryId,
    validIds: expenseCategories.map(c => c.id ?? ''),
    select: setCategoryId,
    // A category handed over by a subscription card is kept, never replaced.
    defaultId: suggestedStart ? undefined : expenseCategories[0]?.id,
  })
  const [note, setNote] = useState('')
  // Monthly by default; a quarterly / yearly item also needs a month it is charged in
  const [period, setPeriod] = useState<1 | 3 | 12>(1)
  const [anchorMonth, setAnchorMonth] = useState(new Date().getMonth() + 1)
  // Editing an existing item: a changed amount is a price change from `priceFrom`
  // (YYYY-MM) unless it is ticked as a correction of a typo
  const [priceFrom, setPriceFrom] = useState(nowYM)
  const [isCorrection, setIsCorrection] = useState(false)
  const [endOpen, setEndOpen] = useState(false)
  const [endMonth, setEndMonth] = useState(nowYM)

  // Per month on average: a yearly 600 € counts as 50 € here (and 600 € in the year)
  const total = useMemo(() => fixedExpenses.reduce((s, e) => s + monthlyEquivalent(e), 0), [fixedExpenses])
  const filteredTotal = useMemo(() =>
    activeCat === null ? total : fixedExpenses.filter(e => catKey(e) === activeCat).reduce((s, e) => s + monthlyEquivalent(e), 0)
  , [fixedExpenses, activeCat, total, catKey])
  const variableTotal = useMemo(() => variableExpenses.reduce((s, e) => s + e.amount, 0), [variableExpenses])
  const animatedFilteredTotal = useCountUp(filteredTotal, 800)

  const filtered = useMemo(
    () => activeCat === null
      ? fixedExpenses
      : fixedExpenses.filter(e => catKey(e) === activeCat),
    [fixedExpenses, activeCat, catKey]
  )

  // key (category name) → how to show it
  const catInfo = useMemo(() => {
    const m = new Map<string, Pick<Category, 'name' | 'icon' | 'color'>>()
    for (const e of fixedExpenses) { const c = catOfRow(e); const k = catKey(e); if (c && k && !m.has(k)) m.set(k, c) }
    return m
  }, [fixedExpenses, catOfRow, catKey])

  const categoryTotals = useMemo(() => {
    const map = new Map<string, number>()
    for (const e of fixedExpenses) {
      const key = catKey(e)
      map.set(key, (map.get(key) ?? 0) + monthlyEquivalent(e))
    }
    return Array.from(map.entries())
      .filter(([, amt]) => amt > 0)
      .map(([id, amount]) => ({ id, amount }))
  }, [fixedExpenses, catKey])

  const usedCategoryIds = useMemo(
    () => [...new Set(fixedExpenses.map(catKey))],
    [fixedExpenses, catKey]
  )

  const daysInCurrentMonth = useMemo(() => new Date(year, month, 0).getDate(), [year, month])
  const calendarToday = (() => {
    const n = new Date()
    return (n.getFullYear() === year && n.getMonth() + 1 === month) ? n.getDate() : -1
  })()

  // Viewed month entirely before the real current month → all its payments are already paid
  const isPastMonth = (() => {
    const n = new Date()
    return year < n.getFullYear() || (year === n.getFullYear() && month < n.getMonth() + 1)
  })()

  // Monday-first weekday offset for the compact mobile month grid
  const monthStartWeekday = useMemo(() => (new Date(year, month - 1, 1).getDay() + 6) % 7, [year, month])
  const calendarCells = useMemo(() => {
    const cells: (number | null)[] = Array(monthStartWeekday).fill(null)
    for (let d = 1; d <= daysInCurrentMonth; d++) cells.push(d)
    while (cells.length % 7 !== 0) cells.push(null)
    return cells
  }, [monthStartWeekday, daysInCurrentMonth])

  // The viewed month's payments for the side panel: how many are paid (due
  // day reached, the same rule as the totals) and how much is still to come
  const monthItems = fixedExpenses.filter(e => occursInMonth(e, month))
  const paidItems = monthItems.filter(e => isFixedExpenseDue(e.dayOfMonth, month, year))
  const monthSum = monthItems.reduce((s, e) => s + e.amount, 0)
  const paidSum = paidItems.reduce((s, e) => s + e.amount, 0)

  // O8: one colour rule (utils/countdown): red overdue / today, amber tomorrow, else neutral
  const countdownBadge = (daysUntil: number) => countdownBadgeOf(daysUntil, t.expenses.fixed.countdown, locale)
  // Phone hero: the next payment still to come in the viewed (current) month
  const nextDueDay = calendarToday === -1 ? null
    : monthItems.filter(e => !paidItems.includes(e)).reduce<number | null>((min, e) => min === null || e.dayOfMonth < min ? e.dayOfMonth : min, null)
  const nextDue = nextDueDay === null ? null : countdownBadge(nextDueDay - calendarToday)

  function openAdd() {
    setEditing(null)
    setLabel(''); setAmount(''); setDayOfMonth('1')
    setCategoryId(expenseCategories[0]?.id ?? '')
    setNote('')
    setPeriod(1); setAnchorMonth(new Date().getMonth() + 1)
    setSuggestedStart(null)
    setSheetOpen(true)
  }
  // The bottom nav's "+" opens this page's own form (it replaced the floating button)
  usePageAdd(() => { if (!sheetOpen) openAdd() })

  function openFromSuggestion(s: SubscriptionSuggestion) {
    setEditing(null)
    setLabel(s.name); setAmount(formatAmountInput(s.amount, decimalSeparator(locale))); setDayOfMonth(String(s.dayOfMonth))
    setCategoryId(s.categoryId && expenseCategories.some(c => c.id === s.categoryId) ? s.categoryId : '')
    setNote('')
    setPeriod(1); setAnchorMonth(new Date().getMonth() + 1)
    setSuggestedStart(s.nextDate); setStartMonth(s.nextDate.slice(0, 7))
    setSheetOpen(true)
  }

  // N1: the statement shows a new price; the form opens on that fixed expense
  // with the new amount, changed from this month on (history keeps the old one)
  function openPriceChange(c: PriceChange) {
    const e = fixedExpenses.find(x => x.label === c.fixedLabel && isMine(x.ownerId))
    if (!e) return
    openEdit(e)
    setAmount(formatAmountInput(c.newAmount, decimalSeparator(locale)))
  }

  function openEdit(e: FixedExpense) {
    if (!isMine(e.ownerId)) return
    if (!rowActions(e, offline).canEdit) { if (offline) notify(t.offline.editOffline); return }
    setEditing(e); setLabel(e.label); setAmount(formatAmountInput(e.amount, decimalSeparator(locale)))
    setDayOfMonth(String(e.dayOfMonth)); setCategoryId(e.categoryId ?? ''); setNote(e.note)
    setPeriod(e.period ?? 1); setAnchorMonth(e.anchorMonth ?? new Date().getMonth() + 1)
    setPriceFrom(nowYM); setIsCorrection(false); setEndOpen(false); setEndMonth(nowYM)
    setSheetOpen(true)
  }

  function closeSheet() { setSheetOpen(false); setEditing(null); setSuggestedStart(null) }

  // Clear selected day when the visible month changes — adjust state during render
  const [prevMonthKey, setPrevMonthKey] = useState(`${month}-${year}`)
  if (prevMonthKey !== `${month}-${year}`) {
    setPrevMonthKey(`${month}-${year}`)
    setSelectedCalendarDay(null)
  }

  async function handleSave() {
    const amt = (parseAmountInput(amount) ?? NaN)
    const day = parseInt(dayOfMonth)
    if (!label.trim() || isNaN(amt) || amt <= 0 || isNaN(day) || day < 1 || day > 31) return
    const catId = categoryId || null
    try {
      if (editing?.id != null) {
        await updateFixedExpense(editing.id, { label: label.trim(), amount: amt, dayOfMonth: day, categoryId: catId, note, period, anchorMonth: period === 1 ? undefined : anchorMonth }, isCorrection ? undefined : priceFrom)
      } else {
        // From a subscription card: start at its next charge, or the first of the month picked instead
        const start = suggestedStart
          ? (startMonth === suggestedStart.slice(0, 7) ? suggestedStart : `${startMonth}-01`)
          : undefined
        // No undo: deleting a fixed expense removes its whole series by name.
        await addFixedExpense({ label: label.trim(), amount: amt, dayOfMonth: day, categoryId: catId, note, period, anchorMonth: period === 1 ? undefined : anchorMonth }, start)
      }
      closeSheet()
      feedback.saved()
    } catch (err) {
      feedback.failed(err)
    }
  }

  async function handleDelete(id: string) {
    await deleteFixedExpense(id)
    setDeleteId(null)
  }


  const MONTHS_SK = t.monthsShort

  // "Podľa kategórie": one figure per row (per month or per year, switchable),
  // largest first, with a thin bar for its share of all fixed expenses
  const sortedCategoryTotals = [...categoryTotals].sort((a, b) => b.amount - a.amount)
  const periodFactor = catPeriod === 'year' ? 12 : 1
  const yearlyContent = categoryTotals.length > 0 ? (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {sortedCategoryTotals.map(({ id, amount: catAmt }, i) => {
        const cat = catInfo.get(id)
        const Icon = CATEGORY_ICON_MAP[cat?.icon ?? ''] ?? Tag
        const color = cat?.color ?? FALLBACK_COLOR
        return (
          <div key={id || '__none__'} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: i > 0 ? '1px solid var(--aurora-gline)' : 'none' }}>
            <span style={{ width: 28, height: 28, borderRadius: 9, background: `color-mix(in srgb, ${color} 16%, transparent)`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Icon size={14} color={color} strokeWidth={1.8} />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cat?.name ?? '—'}</span>
                <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 13, fontWeight: 700, color: 'var(--aurora-hi)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{formatAmount(catAmt * periodFactor)}</span>
              </div>
              <div style={{ height: 3, borderRadius: 99, background: 'var(--aurora-gline)', marginTop: 5, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${total > 0 ? (catAmt / total) * 100 : 0}%`, background: color, borderRadius: 99 }} />
              </div>
            </div>
          </div>
        )
      })}
      <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 10, marginTop: 2, borderTop: '1px solid var(--aurora-gline)', fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)' }}>
        <span>{t.annual.total}</span>
        <span style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, color: 'var(--aurora-hi)' }}>{formatAmount(total * periodFactor)}</span>
      </div>
    </div>
  ) : null

  const vsContent = (total > 0 || variableTotal > 0) ? (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      <div style={{ width: 100, height: 100, flexShrink: 0, minHeight: 100 }}>
        {mounted && (
          <ResponsiveContainer width={100} height={100}>
            <PieChart>
              <Pie
                data={[
                  { name: t.nav.fixed, value: total > 0 ? total : 0.001 },
                  { name: t.nav.variable, value: variableTotal > 0 ? variableTotal : 0.001 },
                ]}
                cx="50%" cy="50%" innerRadius={28} outerRadius={46}
                paddingAngle={2} dataKey="value" startAngle={90} endAngle={-270}
              >
                <Cell fill="var(--aurora-amber)" />
                <Cell fill="var(--aurora-violet)" />
              </Pie>
              <Tooltip
                formatter={(v) => [formatAmount(Number(v))]}
                contentStyle={{ background: 'var(--aurora-panel)', border: '1px solid var(--aurora-gline)', borderRadius: 8, fontSize: 12, fontFamily: "'Manrope', sans-serif", color: 'var(--aurora-hi)' }}
              />
            </PieChart>
          </ResponsiveContainer>
        )}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--aurora-amber)', flexShrink: 0 }} />
          <div>
            <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)' }}>{t.nav.fixed}</div>
            <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 13, fontWeight: 700, color: 'var(--aurora-hi)' }}>{formatAmount(total)}</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--aurora-violet)', flexShrink: 0 }} />
          <div>
            <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)' }}>{t.nav.variable}</div>
            <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 13, fontWeight: 700, color: 'var(--aurora-hi)' }}>{formatAmount(variableTotal)}</div>
          </div>
        </div>
        {(total + variableTotal) > 0 && (
          <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-amber)', fontWeight: 700, marginTop: 8 }}>
            {t.nav.fixed} {formatPercent((total / (total + variableTotal)) * 100)}
          </div>
        )}
      </div>
    </div>
  ) : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>

      <CsvImportModal open={csvOpen} onClose={() => setCsvOpen(false)} filterType="expense" />


      {/* Content row */}
      <div style={{ flex: 1, display: 'flex', alignItems: 'flex-start', minHeight: 0, overflowY: 'auto', paddingLeft: 'var(--page-inset, 0px)', paddingRight: 'var(--page-inset, 0px)' }}>

        {/* Main area — the row above is the single scroller, so the scrollbar sits at the screen edge */}
        {/* The room for the FAB / bottom bar is at the end of the column, not under the list —
            there it left an empty gap above "Fixné vs Variabilné" on phones */}
        <div style={{ flex: 1, minWidth: 0, paddingTop: 20, paddingLeft: 20, paddingRight: 20, paddingBottom: 'var(--page-pad-bottom)', display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* Hero wallet card */}
          <HeroCard variant="fixed" compact>
            <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-hi)', fontWeight: 600, marginBottom: 6 }}>
              {t.expenses.fixed.title} · {t.expenses.fixed.recurringMonthly}
            </div>
            <div className="hero-split dt-only">
            <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap' as const }}>
              <span style={{
                fontFamily: "'Outfit', sans-serif", fontWeight: 800, fontSize: 'clamp(34px, 9vw, 44px)', lineHeight: 1,
                background: 'linear-gradient(120deg, var(--aurora-hi), var(--aurora-amber))',
                WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent',
              }}>
                {formatAmountParts(animatedFilteredTotal).main}
              </span>
              <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 20, fontWeight: 700, color: 'var(--aurora-hi)' }}>
                {formatAmountParts(animatedFilteredTotal).rest}{t.expenses.perMonthSuffix}
              </span>
            </div>
            <div className="hero-stats" style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <div style={{ background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 16, padding: '8px 12px', flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-hi)', fontWeight: 600, marginBottom: 4 }}>{t.expenses.fixed.yearlyLabel}</div>
                <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 700, color: 'var(--aurora-hi)' }}>{formatAmount(filteredTotal * 12)}</div>
              </div>
              <div style={{ background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 16, padding: '8px 12px', flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-hi)', fontWeight: 600, marginBottom: 4 }}>{t.expenses.fixed.installmentsLabel}</div>
                <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 700, color: 'var(--aurora-hi)' }}>{filtered.length}</div>
              </div>
            </div>
            </div>
            {/* Phone (HM): the bar is the viewed month, paid against still to come */}
            <HeroLedger
              figure={<HeroFigure main={formatAmountParts(animatedFilteredTotal).main} rest={`${formatAmountParts(animatedFilteredTotal).rest}${t.expenses.perMonthSuffix}`} />}
              sub={<>{t.expenses.fixed.yearlyLabel} <b>{formatAmount(filteredTotal * 12)}</b>{monthItems.length > 0 ? ` · ${t.expenses.fixed.statusCount.replace('{paid}', String(paidItems.length)).replace('{total}', String(monthItems.length))}` : ''}</>}
              segments={[
                { value: paidSum, color: 'var(--aurora-amber)' },
                { value: monthSum - paidSum, color: 'var(--aurora-gline)' },
              ]}
              cells={[
                { key: 'paid', label: t.expenses.fixed.heroPaid, value: formatAmount(paidSum), dot: 'var(--aurora-amber)' },
                { key: 'due', label: t.expenses.fixed.heroDue, value: formatAmount(monthSum - paidSum), dot: 'var(--aurora-gline)' },
                { key: 'next', label: t.expenses.fixed.nextPayment, value: nextDue ? nextDue.text : '—', color: nextDue && nextDue.tone !== 'neutral' ? nextDue.color : undefined },
              ]}
            />
          </HeroCard>

          <SubscriptionSuggestions onAdd={openFromSuggestion} onEditPrice={openPriceChange} />

          {/* View toggle — mobile only (desktop always shows calendar + list stacked) */}
          <div className="lg:hidden">
            <div style={{ display: 'flex', background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 16, padding: 4, gap: 2 }}>
              {(['list', 'calendar'] as const).map(v => {
                const isActive = mobileView === v
                return (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setMobileView(v)}
                    style={{
                      flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px 0',
                      borderRadius: 12, fontSize: 12.5, fontWeight: 600, border: 'none', cursor: 'pointer',
                      transition: 'all 0.15s',
                      background: isActive ? 'linear-gradient(135deg,var(--aurora-violet),var(--aurora-fuchsia))' : 'transparent',
                      color: isActive ? '#fff' : 'var(--aurora-lo)',
                      fontFamily: "'Manrope', sans-serif",
                    }}
                  >
                    {v === 'list' ? <ListIcon size={14} /> : <Calendar size={14} />}
                    {v === 'list' ? t.expenses.fixed.viewList : t.expenses.fixed.viewCalendar}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Compact month-grid calendar — mobile only */}
          <div className={mobileView === 'calendar' ? 'lg:hidden' : 'hidden'}>
            {/* Compact grid: 30 px rows, plain numbers; only payment days get a
                fill (the same accent ramp as the desktop strip), today a ring */}
            <GlassCard radius={18} style={{ padding: '14px 14px 12px' }}>
              <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', marginBottom: 10 }}>{t.expenses.fixed.monthCalendar}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 3, marginBottom: 4 }}>
                {t.daysShort.map(d => (
                  <div key={d} style={{ textAlign: 'center', fontFamily: "'Manrope', sans-serif", fontSize: 11, fontWeight: 600, color: 'var(--aurora-faint)' }}>{d}</div>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 3 }}>
                {calendarCells.map((day, i) => {
                  if (day === null) return <div key={`empty-${i}`} />
                  const dayFixed = fixedExpenses.filter(f => f.dayOfMonth === day && occursInMonth(f, month))
                  const sum = dayFixed.reduce((s, f) => s + f.amount, 0)
                  const hasPayment = dayFixed.length > 0
                  const isToday = day === calendarToday
                  const isPast = calendarToday > 0 && day < calendarToday
                  const isSelected = selectedCalendarDay === day
                  return (
                    <button
                      key={day}
                      type="button"
                      disabled={!hasPayment}
                      aria-pressed={hasPayment ? isSelected : undefined}
                      title={hasPayment ? dayFixed.map(f => `${f.label} ${formatAmount(f.amount)}`).join(', ') : undefined}
                      onClick={() => setSelectedCalendarDay(isSelected ? null : day)}
                      style={{
                        height: 30,
                        borderRadius: 8,
                        background: hasPayment ? heatBg(heatLevel(sum)) : 'transparent',
                        border: 'none',
                        boxShadow: isSelected ? 'inset 0 0 0 1.5px var(--aurora-hi)' : isToday ? 'inset 0 0 0 1.5px var(--aurora-violet)' : 'none',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: 12.5, fontWeight: hasPayment || isToday ? 700 : 500, fontFamily: "'Outfit', sans-serif",
                        color: hasPayment ? heatInk(heatLevel(sum)) : isToday ? 'var(--aurora-violet-text)' : isPast ? 'var(--aurora-faint)' : 'var(--aurora-lo)',
                        filter: hasPayment && isPast ? 'saturate(0.5)' : undefined,
                        opacity: hasPayment && isPast ? 0.75 : 1,
                        cursor: hasPayment ? 'pointer' : 'default',
                        padding: 0,
                      }}
                    >
                      {day}
                    </button>
                  )
                })}
              </div>
            </GlassCard>

            {/* Inline expansion — payments due on the selected day */}
            {selectedCalendarDay !== null && (() => {
              const dayPayments = fixedExpenses.filter(f => f.dayOfMonth === selectedCalendarDay && occursInMonth(f, month))
              return (
                <GlassCard radius={16} style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {dayPayments.length === 0 ? (
                    <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', margin: 0 }}>{t.expenses.fixed.noPaymentsThisDay}</p>
                  ) : dayPayments.map(e => {
                    const cat = catOfRow(e)
                    const Icon = CATEGORY_ICON_MAP[cat?.icon ?? ''] ?? Tag
                    const color = cat?.color ?? FALLBACK_COLOR
                    return (
                      <div key={e.id ?? e.label} style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }} onClick={() => openEdit(e)}>
                        <div style={{ width: 34, height: 34, borderRadius: 10, background: catBg(color), display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          <Icon size={15} color={color} strokeWidth={1.8} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 500, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.label}</div>
                          <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)' }}>{cat?.name ?? '—'}</div>
                        </div>
                        <span style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 13, color: 'var(--aurora-amber)', flexShrink: 0 }}>{formatAmount(e.amount)}</span>
                      </div>
                    )
                  })}
                </GlassCard>
              )
            })()}
          </div>

          {/* Calendar strip — desktop only */}
          <div className="hidden lg:block">
          <GlassCard radius={18}>
            <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-lo)', marginBottom: 14 }}>{t.expenses.fixed.monthCalendar}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(31, 1fr)', gap: 2, marginBottom: 8 }}>
              {Array.from({ length: daysInCurrentMonth }, (_, i) => {
                const day = i + 1
                const dayFixed = fixedExpenses.filter(f => f.dayOfMonth === day && occursInMonth(f, month))
                const sum = dayFixed.reduce((s, f) => s + f.amount, 0)
                const isToday = day === calendarToday
                const isPast = calendarToday > 0 && day < calendarToday
                const hasPayment = dayFixed.length > 0
                return (
                  <div
                    key={day}
                    title={hasPayment ? dayFixed.map(f => `${f.label} ${formatAmount(f.amount)}`).join(', ') : t.expenses.fixed.noExpenses}
                    style={{
                      aspectRatio: '1',
                      borderRadius: 6,
                      background: hasPayment
                        ? heatBg(heatLevel(sum))
                        : 'var(--aurora-glass)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 12, fontWeight: 600, fontFamily: "'Outfit', sans-serif",
                      color: hasPayment ? heatInk(heatLevel(sum)) : isToday ? 'var(--aurora-violet-text)' : 'var(--aurora-faint)',
                      border: isToday ? '1.5px solid var(--aurora-violet)' : '1px solid transparent',
                      filter: isPast ? 'saturate(0.5)' : undefined,
                      cursor: hasPayment ? 'pointer' : 'default',
                      transition: 'transform 0.12s',
                    }}
                    onMouseEnter={e => { if (hasPayment) (e.currentTarget as HTMLDivElement).style.transform = 'scale(1.18)' }}
                    onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.transform = 'scale(1)' }}
                  >
                    {day}
                  </div>
                )
              })}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', marginTop: 6, flexWrap: 'wrap' as const }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 3, background: heatBg(1), display: 'inline-block' }} />{t.dashboard.heatmapSmall}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 3, background: heatBg(2), display: 'inline-block' }} />{t.dashboard.heatmapMedium}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 3, background: heatBg(3), display: 'inline-block' }} />{t.dashboard.heatmapLarge.replace('{amount}', formatAmount(HEAT_LARGE_FROM))}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 5, marginLeft: 'auto' }}><span style={{ width: 9, height: 9, borderRadius: 3, background: 'transparent', border: '1.5px solid var(--aurora-violet)', display: 'inline-block' }} />{t.dashboard.heatmapToday}</span>
            </div>
          </GlassCard>
          </div>

          {/* Category filter pills */}
          {usedCategoryIds.filter(id => id !== '').length >= 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', gap: 8, overflowX: 'auto', flexWrap: 'nowrap' }}>
                  <button type="button" onClick={() => setActiveCat(null)} style={pillStyle(activeCat === null)}>
                    {t.expenses.fixed.allCategories}
                  </button>
                  {usedCategoryIds.filter(id => id !== '').map(catId => {
                    const cat = catInfo.get(catId)
                    const isActive = activeCat === catId
                    const Icon = CATEGORY_ICON_MAP[cat?.icon ?? ''] ?? Tag
                    return (
                      <button key={catId} type="button" onClick={() => setActiveCat(isActive ? null : catId)} style={pillStyle(isActive)}>
                        <Icon size={14} color="currentColor" strokeWidth={1.8} />
                        <span>{cat?.name ?? '—'}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Expense list — upcoming/past split (mobile: hidden while calendar view is active) */}
          <div className={mobileView === 'list' ? undefined : 'hidden lg:block'}>
          {listLoading ? <ListSkeleton /> : listFailed ? <QueryError onRetry={listRetry} /> : fixedExpenses.length === 0 ? (
            <GlassCard radius={18}>
              <div className="empty-state">
                <Repeat size={40} color="var(--aurora-faint)" style={{ marginBottom: 4 }} />
                <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 16, fontWeight: 700, color: 'var(--aurora-hi)', margin: 0 }}>{t.expenses.fixed.emptyTitle}</p>
                <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', margin: 0 }}>{t.expenses.fixed.emptySubtitle}</p>
                <EmptyStateAction label={t.firstRun.emptyFixed} onClick={openAdd} />
              </div>
            </GlassCard>
          ) : filtered.length === 0 ? (
            <GlassCard radius={18} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '32px 24px' }}>
              <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)', margin: 0 }}>{t.expenses.fixed.filteredEmpty}</p>
            </GlassCard>
          ) : (() => {
            // Quarterly / yearly items not charged in the viewed month get their own section
            const inMonth = filtered.filter(e => occursInMonth(e, month))
            const otherMonths = filtered.filter(e => !occursInMonth(e, month))
            const nextChargeMonth = (e: FixedExpense) => {
              for (let step = 1; step <= 12; step++) { const m = ((month - 1 + step) % 12) + 1; if (occursInMonth(e, m)) return m }
              return month
            }
            const upcomingList = inMonth.filter(e => !isPastMonth && (calendarToday === -1 || e.dayOfMonth >= calendarToday)).sort((a, b) => a.dayOfMonth - b.dayOfMonth)
            const pastList = isPastMonth ? inMonth.slice().sort((a, b) => a.dayOfMonth - b.dayOfMonth) : calendarToday === -1 ? [] : inMonth.filter(e => e.dayOfMonth < calendarToday).sort((a, b) => b.dayOfMonth - a.dayOfMonth)

            const renderCard = (expense: typeof filtered[0], isPast = false) => {
              const cat = catOfRow(expense)
              const owner = ownerOf(expense.ownerId)
              const Icon = CATEGORY_ICON_MAP[cat?.icon ?? ''] ?? Tag
              const color = cat?.color ?? FALLBACK_COLOR
              const daysUntil = ((expense.dayOfMonth - (calendarToday > 0 ? calendarToday : new Date().getDate()) + 31) % 31)
              const badge = countdownBadge(daysUntil)
              const monthAbbr = MONTHS_SK[month - 1] ?? ''
              return (
                <SwipeableRow key={expense.id} radius={0} disabled={!rowActions(expense, offline, isMine(expense.ownerId)).canDelete} onDelete={() => setDeleteId(expense.id!)} isOpen={openSwipeId === expense.id} onOpen={() => setOpenSwipeId(expense.id!)}>
                  <DenseRow onClick={() => openEdit(expense)} className="expense-row" style={{ opacity: isPast ? 0.65 : 1 }}>
                    {/* Date tile */}
                    <div style={{
                      width: 46, height: 46, borderRadius: 12, flexShrink: 0,
                      background: isPast || badge.tone === 'neutral' ? 'var(--aurora-glass)' : badge.bg,
                      border: '1px solid transparent',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1,
                    }}>
                      <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 17, fontWeight: 700, color: isPast ? 'var(--aurora-faint)' : badge.tone === 'neutral' ? 'var(--aurora-hi)' : badge.color, lineHeight: 1 }}>{expense.dayOfMonth}</span>
                      <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 600, color: 'var(--aurora-faint)' }}>{monthAbbr}</span>
                    </div>
                    {/* Category icon */}
                    <div style={{ width: 34, height: 34, borderRadius: 10, background: catBg(color), display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Icon size={15} color={color} strokeWidth={1.8} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 14, fontWeight: 500, color: isPast ? 'var(--aurora-lo)' : 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{expense.label}</div>
                      <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', marginTop: 2 }}>{cat?.name ?? '—'}{expense.period === 12 ? ` · ${t.expenses.fixed.periodYearly}` : expense.period === 3 ? ` · ${t.expenses.fixed.periodQuarterly}` : ''}</div>
                      <PendingBadge state={expense.pending} />
                    </div>
                    <div className="row-end" style={{ flexShrink: 0 }}>
                    <div className="row-amount" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {owner && <span title={owner.name} style={{ display: 'flex' }}><MemberAvatar userId={owner.id} userName={owner.name} size={20} avatarUrl={owner.avatar_url} /></span>}
                        <span style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 14, color: isPast ? 'var(--aurora-faint)' : 'var(--aurora-expense)' }}>{formatAmount(expense.amount)}</span>
                      </span>
                      {!isPast && <span style={{ fontSize: 12, fontWeight: 600, color: badge.color, background: badge.bg, padding: '2px 7px', borderRadius: 20 }}>{badge.text}</span>}
                      {isPast && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 12, fontWeight: 600, color: 'var(--aurora-emerald)', background: 'rgba(52,211,153,0.15)', border: '1px solid rgba(52,211,153,0.3)', padding: '2px 8px', borderRadius: 20 }}>
                          <CheckCircle2 size={11} /> {t.expenses.paid}
                        </span>
                      )}
                    </div>
                    {isMine(expense.ownerId) && <div className="expense-actions hidden lg:flex" style={{ alignItems: 'center', gap: 2 }} onClick={ev => ev.stopPropagation()}>
                      <button type="button" className="hit-44" onClick={() => openEdit(expense)} disabled={!rowActions(expense, offline, isMine(expense.ownerId)).canEdit} aria-label={t.common.edit} title={t.common.edit} style={{ width: 30, height: 30, borderRadius: 8, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--aurora-faint)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Pencil size={13} /></button>
                      <button type="button" className="hit-44" onClick={() => setDeleteId(expense.id!)} disabled={!rowActions(expense, offline, isMine(expense.ownerId)).canDelete} aria-label={t.common.delete} title={t.common.delete} style={{ width: 30, height: 30, borderRadius: 8, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--aurora-faint)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Trash2 size={13} /></button>
                    </div>}
                    </div>
                  </DenseRow>
                </SwipeableRow>
              )
            }

            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onClick={() => setOpenSwipeId(null)}>
                {upcomingList.length > 0 && (
                  <>
                    {calendarToday > 0 && (
                      <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', marginBottom: 2, marginTop: 4 }}>
                        {t.expenses.fixed.upcoming}
                      </div>
                    )}
                    <DenseCard>{upcomingList.map(e => renderCard(e, false))}</DenseCard>
                  </>
                )}
                {pastList.length > 0 && (
                  <>
                    <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', marginBottom: 2, marginTop: 8 }}>
                      {t.expenses.paidThisMonth}
                    </div>
                    <DenseCard>{pastList.map(e => renderCard(e, true))}</DenseCard>
                  </>
                )}
                {otherMonths.length > 0 && (
                  <>
                    <div style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', marginBottom: 2, marginTop: 8 }}>
                      {t.expenses.fixed.otherMonths}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {otherMonths.map(e => (
                        <GlassCard key={e.id} radius={14} onClick={() => openEdit(e)} style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13.5, fontWeight: 500, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.label}</div>
                            <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', marginTop: 2 }}>
                              {e.period === 12 ? t.expenses.fixed.periodYearly : t.expenses.fixed.periodQuarterly} · {t.expenses.fixed.nextCharge.replace('{month}', t.months[nextChargeMonth(e) - 1])}
                            </div>
                          </div>
                          <span style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 14, color: 'var(--aurora-lo)', flexShrink: 0 }}>{formatAmount(e.amount)}</span>
                        </GlassCard>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )
          })()}
          </div>

          {endedExpenses.length > 0 && (
            <details>
              <summary style={{ cursor: 'pointer', fontFamily: "'Manrope', sans-serif", fontSize: 12.5, color: 'var(--aurora-faint)' }}>
                {t.expenses.fixed.endedSection.replace('{n}', String(endedExpenses.length))}
              </summary>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                {endedExpenses.map(e => (
                  <GlassCard key={e.id} radius={14} onClick={() => openEdit(e)} style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', opacity: 0.75 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13.5, fontWeight: 500, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.label}</div>
                      <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', marginTop: 2 }}>
                        {t.expenses.fixed.endedBadge.replace('{month}', e.endedOn ? `${e.endedOn.slice(5, 7)}/${e.endedOn.slice(0, 4)}` : '')}
                      </div>
                    </div>
                    <span style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 14, color: 'var(--aurora-faint)', flexShrink: 0 }}>{formatAmount(e.amount)}</span>
                  </GlassCard>
                ))}
              </div>
            </details>
          )}

          {/* Mobile: vs variable card — after the payments, which are what the page is for */}
          <div className="lg:hidden">
            {vsContent && (
              <div>
                <h3 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 16, fontWeight: 700, color: 'var(--aurora-hi)', margin: '0 0 12px' }}>{t.expenses.fixed.vsVariable}</h3>
                <GlassCard radius={18}>
                  {vsContent}
                </GlassCard>
              </div>
            )}
          </div>
        </div>

        {/* Right panel — desktop only */}
        <div className="hidden lg:flex" style={{ width: 280, flexShrink: 0, padding: '20px 20px 20px 0', flexDirection: 'column', gap: 16 }}>
          {/* U8: the month's status: paid so far and what is still to come */}
          {monthItems.length > 0 && (
            <GlassCard radius={16}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
                <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', margin: 0 }}>{t.months[month - 1]}</p>
                <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', whiteSpace: 'nowrap' }}>
                  {t.expenses.fixed.statusCount.replace('{paid}', String(paidItems.length)).replace('{total}', String(monthItems.length))}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)' }}>
                  <b style={{ fontFamily: "'Outfit', sans-serif", fontSize: 20, fontWeight: 700, color: 'var(--aurora-hi)' }}>{formatAmount(paidSum)}</b> {t.expenses.fixed.statusPaid}
                </span>
                <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)' }}>
                  {t.expenses.fixed.statusLeft} <b style={{ color: 'var(--aurora-hi)' }}>{formatAmount(monthSum - paidSum)}</b>
                </span>
              </div>
              <div style={{ height: 7, borderRadius: 99, background: 'var(--aurora-gline)', overflow: 'hidden', marginTop: 10 }}>
                <div style={{ height: '100%', borderRadius: 99, width: `${monthSum > 0 ? Math.min(100, (paidSum / monthSum) * 100) : 0}%`, background: 'var(--aurora-emerald)' }} />
              </div>
            </GlassCard>
          )}
          {/* Quarterly / yearly bills: how much to put aside a month, and the next three */}
          {(() => {
            const reserve = monthlyReserve(fixedExpenses)
            if (reserve <= 0) return null
            const next = upcomingIrregular(fixedExpenses, new Date())
            return (
              <GlassCard radius={16}>
                <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', margin: '0 0 10px' }}>{t.expenses.fixed.reserveTitle}</p>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 20, fontWeight: 700, color: 'var(--aurora-hi)' }}>{formatAmount(reserve)}</span>
                  <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12.5, color: 'var(--aurora-lo)' }}>{t.expenses.fixed.reservePerMonth}</span>
                </div>
                <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 11.5, color: 'var(--aurora-faint)', margin: '4px 0 0' }}>{t.expenses.fixed.reserveHint}</p>
                {next.length > 0 && (
                  <>
                    <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 700, color: 'var(--aurora-faint)', margin: '12px 0 6px' }}>{t.expenses.fixed.upcoming}</p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                      {next.map(c => (
                        <div key={`${c.item.id}-${c.year}-${c.month}`} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ flex: 1, minWidth: 0, fontFamily: "'Manrope', sans-serif" }}>
                            <div style={{ fontSize: 13, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.item.label}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--aurora-faint)' }}>{new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', ...(c.year !== new Date().getFullYear() ? { year: 'numeric' } : {}) }).format(new Date(c.year, c.month - 1, Math.min(c.item.dayOfMonth, new Date(c.year, c.month, 0).getDate())))}</div>
                          </div>
                          <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 13, fontWeight: 700, color: 'var(--aurora-hi)', flexShrink: 0 }}>{formatAmount(c.item.amount)}</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </GlassCard>
            )
          })()}
          <GlassCard radius={16}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
              <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', margin: 0, whiteSpace: 'nowrap' }}>{t.expenses.fixed.byCategory}</p>
              <div role="group" aria-label={t.expenses.fixed.byCategory} style={{ display: 'inline-flex', background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 10, padding: 2 }}>
                {(['month', 'year'] as const).map(p => (
                  <button key={p} type="button" aria-pressed={catPeriod === p} onClick={() => setCatPeriod(p)}
                    style={{ padding: '3px 7px', borderRadius: 8, border: 'none', cursor: 'pointer', fontFamily: "'Manrope', sans-serif", fontSize: 11, fontWeight: 600, background: catPeriod === p ? 'var(--aurora-hover)' : 'transparent', color: catPeriod === p ? 'var(--aurora-hi)' : 'var(--aurora-faint)' }}>
                    {p === 'month' ? t.expenses.fixed.monthlyLabel : t.expenses.fixed.yearlyLabel}
                  </button>
                ))}
              </div>
            </div>
            {yearlyContent}
          </GlassCard>
          {vsContent && (
            <GlassCard radius={16}>
              <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', margin: '0 0 12px' }}>{t.expenses.fixed.vsVariable}</p>
              {vsContent}
            </GlassCard>
          )}
        </div>

      </div>

      {/* Edit/Add sheet */}
      <CompactModal
        open={sheetOpen}
        onClose={closeSheet}
        icon={Repeat} iconColor="#FBBF24" iconBg="rgba(251,191,36,.16)"
        title={editing ? t.expenses.fixed.editTitle : t.expenses.fixed.newTitle}
        submitLabel={editing ? t.common.saveChanges : t.fab.saveFixed}
        onSubmit={handleSave}
        autoFocusAmount={!editing}
        onDelete={editing?.id ? () => { const id = editing.id!; closeSheet(); setDeleteId(id) } : undefined}
        submitDisabled={!label.trim() || !amount}
        submitHint={!amount ? t.common.needAmount : t.common.needName}
        onImportCsv={editing ? undefined : () => { closeSheet(); setTimeout(() => setCsvOpen(true), 150) }}
      >
        <AmountEntry value={amount} onValueChange={setAmount} />

        <input
          type="text"
          placeholder={t.expenses.fixed.namePlaceholder}
          value={label}
          onChange={e => setLabel(e.target.value)}
          style={{ width: '100%', background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 14, padding: '11px 14px', color: 'var(--aurora-hi)', fontSize: 13, fontFamily: "'Manrope', sans-serif", outline: 'none', boxSizing: 'border-box' }}
        />

        {pickerCats.length > 0 && (
          <CategoryPicker
            categories={pickerCats} selectedId={categoryId}
            onPick={id => { suggestion.pickedManually(); setCategoryId(prev => prev === id ? '' : id) }}
          />
        )}
        <SuggestedCategoryHint name={expenseCategories.find(c => c.id === suggestion.suggestedId)?.name} />

        <div role="group" aria-label={t.expenses.fixed.periodLabel} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {([[1, t.expenses.fixed.periodMonthly], [3, t.expenses.fixed.periodQuarterly], [12, t.expenses.fixed.periodYearly]] as const).map(([value, text]) => (
            <button
              key={value}
              type="button"
              aria-pressed={period === value}
              onClick={() => setPeriod(value)}
              style={{ padding: '7px 12px', borderRadius: 99, fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 600, cursor: 'pointer', ...chipColors(period === value) }}
            >{text}</button>
          ))}
          {period !== 1 && (
            <select
              aria-label={t.expenses.fixed.anchorLabel}
              value={anchorMonth}
              onChange={e => setAnchorMonth(Number(e.target.value))}
              style={{ padding: '7px 10px', borderRadius: 12, border: '1px solid transparent', background: 'var(--aurora-glass)', color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", fontSize: 12, colorScheme: 'var(--aurora-color-scheme)' }}
            >
              {t.months.map((name, i) => <option key={name} value={i + 1}>{t.expenses.fixed.anchorLabel}: {name}</option>)}
            </select>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div role="group" aria-label={t.expenses.fixed.dueDay} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 12, padding: '6px 10px' }}>
            <button
              type="button"
              className="hit-44"
              aria-label={t.common.dayDecrease}
              onClick={() => setDayOfMonth(d => String(Math.max(1, parseInt(d || '1') - 1)))}
              style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--aurora-gline)', border: 'none', color: 'var(--aurora-hi)', fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >−</button>
            <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-lo)', fontWeight: 600 }}>{t.expenses.fixed.dayShort}</span>
            <input
              type="text"
              inputMode="numeric"
              className="day-stepper-input"
              aria-label={t.expenses.fixed.dayLabel}
              value={dayOfMonth}
              onFocus={e => e.currentTarget.select()}
              onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 2); setDayOfMonth(v && parseInt(v) > 31 ? '31' : v) }}
              onBlur={() => { if (!dayOfMonth || parseInt(dayOfMonth) < 1) setDayOfMonth('1') }}
            />
            <button
              type="button"
              className="hit-44"
              aria-label={t.common.dayIncrease}
              onClick={() => setDayOfMonth(d => String(Math.min(31, parseInt(d || '1') + 1)))}
              style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--aurora-gline)', border: 'none', color: 'var(--aurora-hi)', fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >+</button>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'linear-gradient(135deg,#FBBF24,#f59e0b)', border: '1px solid transparent', borderRadius: 12, padding: '8px 11px', fontSize: 12, color: '#fff', fontWeight: 600, fontFamily: "'Manrope', sans-serif" }}>
            <Repeat size={12} aria-hidden="true" /> {period === 12 ? t.expenses.fixed.periodYearly : period === 3 ? t.expenses.fixed.periodQuarterly : t.expenses.fixed.recurringShort}
          </div>
        </div>
        {/* A new fixed expense is dated today and counts from this month on. */}
        {!editing && <ValidFromHint date={todayISO()} />}

        <input
          type="text"
          placeholder={`${t.expenses.fixed.noteLabel} ${t.common.optional}`}
          value={note}
          onChange={e => setNote(e.target.value)}
          style={{ width: '100%', background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 14, padding: '11px 14px', color: 'var(--aurora-hi)', fontSize: 13, fontFamily: "'Manrope', sans-serif", outline: 'none', boxSizing: 'border-box' }}
        />

        {!editing && suggestedStart && (
          <div style={{ background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 14, padding: '10px 14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-lo)', fontWeight: 600 }}>{t.subscriptions.startLabel}</span>
              <input
                type="month"
                aria-label={t.subscriptions.startLabel}
                value={startMonth}
                onChange={e => e.target.value && setStartMonth(e.target.value)}
                style={{ background: 'var(--aurora-panel)', border: '1px solid var(--aurora-gline)', borderRadius: 10, padding: '6px 10px', color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", fontSize: 13 }}
              />
            </div>
            <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', margin: '6px 0 0', lineHeight: 1.5 }}>
              {t.subscriptions.startHint.replace('{date}', formatDate(suggestedStart))}
            </p>
          </div>
        )}

        {editing && (() => {
          const newAmount = (parseAmountInput(amount) ?? NaN)
          const priceChanged = Number.isFinite(newAmount) && newAmount > 0 && newAmount !== editing.amount
          const box: React.CSSProperties = { background: 'var(--aurora-glass)', border: '1px solid var(--aurora-gline)', borderRadius: 14, padding: '10px 14px' }
          const small: React.CSSProperties = { fontFamily: "'Manrope', sans-serif", fontSize: 12, color: 'var(--aurora-faint)', margin: 0, lineHeight: 1.5 }
          const monthInput: React.CSSProperties = { background: 'var(--aurora-panel)', border: '1px solid var(--aurora-gline)', borderRadius: 10, padding: '6px 10px', color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", fontSize: 13 }
          const ended = isEndedInMonth(editing.endedOn, nowYM)
          return (
            <>
              {priceChanged && (
                <div style={box}>
                  {isCorrection ? (
                    <p style={small}>{t.expenses.fixed.correctionHint}</p>
                  ) : (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span style={{ ...small, color: 'var(--aurora-lo)', fontWeight: 600 }}>{t.expenses.fixed.priceFrom}</span>
                        <input type="month" value={priceFrom} min={editing.history?.[editing.history.length - 1]?.from} onChange={e => e.target.value && setPriceFrom(e.target.value)} style={monthInput} />
                      </div>
                      <p style={{ ...small, marginTop: 6 }}>{t.expenses.fixed.priceFromHint.replace('{amount}', formatAmount(editing.amount))}</p>
                    </>
                  )}
                  <label style={{ ...small, display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, cursor: 'pointer' }}>
                    <input type="checkbox" checked={isCorrection} onChange={e => setIsCorrection(e.target.checked)} />
                    {t.expenses.fixed.correctionLabel}
                  </label>
                </div>
              )}

              {(editing.history?.length ?? 0) > 1 && (
                <div style={box}>
                  <p style={{ ...small, color: 'var(--aurora-lo)', fontWeight: 600, marginBottom: 4 }}>{t.expenses.fixed.history}</p>
                  {editing.history!.map(h => (
                    <p key={h.from} style={small}>{h.from.slice(5)}/{h.from.slice(0, 4)}: <b style={{ color: 'var(--aurora-hi)' }}>{formatAmount(h.amount)}</b></p>
                  ))}
                </div>
              )}

              {ended ? (
                <div style={box}>
                  <p style={small}>{t.expenses.fixed.endedBadge.replace('{month}', editing.endedOn ? `${editing.endedOn.slice(5, 7)}/${editing.endedOn.slice(0, 4)}` : '')}</p>
                  <button type="button" onClick={async () => { await endFixedExpense(editing.id!, null); closeSheet() }} style={{ marginTop: 8, padding: '7px 14px', borderRadius: 10, border: '1px solid var(--aurora-violet)', background: 'transparent', color: 'var(--aurora-violet-text)', cursor: 'pointer', fontFamily: "'Manrope', sans-serif", fontSize: 12.5, fontWeight: 600 }}>
                    {t.expenses.fixed.restore}
                  </button>
                </div>
              ) : endOpen ? (
                <div style={box}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span style={{ ...small, color: 'var(--aurora-lo)', fontWeight: 600 }}>{t.expenses.fixed.endLastMonth}</span>
                    <input type="month" value={endMonth} onChange={e => e.target.value && setEndMonth(e.target.value)} style={monthInput} />
                  </div>
                  <p style={{ ...small, marginTop: 6 }}>{t.expenses.fixed.endHint}</p>
                  <button type="button" onClick={async () => { await endFixedExpense(editing.id!, endMonth); closeSheet() }} style={{ marginTop: 8, padding: '7px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#FBBF24,#f59e0b)', color: '#fff', cursor: 'pointer', fontFamily: "'Manrope', sans-serif", fontSize: 12.5, fontWeight: 700 }}>
                    {t.expenses.fixed.endConfirm}
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => setEndOpen(true)} style={{ alignSelf: 'flex-start', padding: '8px 12px', borderRadius: 12, background: 'var(--aurora-glass)', color: 'var(--aurora-lo)', border: '1px solid transparent', cursor: 'pointer', fontFamily: "'Manrope', sans-serif", fontSize: 12, fontWeight: 600 }}>
                  {t.expenses.fixed.endTitle}
                </button>
              )}
            </>
          )
        })()}

      </CompactModal>

      <ConfirmDialog
        open={deleteId !== null}
        message={t.expenses.fixed.removeSeriesMessage}
        onConfirm={async () => { if (deleteId !== null) await handleDelete(deleteId) }}
        onCancel={() => { setDeleteId(null); setOpenSwipeId(null) }}
      />

    </div>
  )
}
